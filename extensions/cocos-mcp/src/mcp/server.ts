import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as path from "node:path";
import { assert, caught, Fault, record, text } from "../shared/errors";
import { atomicJson } from "../shared/files";
import { readJson } from "../shared/json";
import type { RequestEnvelope as Args, Data, Mutation } from "../shared/types";
import { Clients } from "./clients";
import * as contract from "./contract";
import { ipc } from "./ipc";
import { validate } from "./registry";
import { createMcp, failure, result } from "./transport";
import type { ClientInfo, Connection } from "./types";
interface ServerOptions {
  project: string;
  token?: string;
  invoke: (name: string, args: unknown, id?: string) => Promise<Mutation>;
  port?: number;
  instance?: string;
  writeManifest?: boolean;
  onClientsChanged?: (clients: ClientInfo[]) => void;
}
async function startServer({
  project,
  token = crypto.randomBytes(32).toString("hex"),
  invoke,
  port = 0,
  instance = crypto.randomUUID(),
  writeManifest = true,
  onClientsChanged,
}: ServerOptions) {
  const root = fs.realpathSync(project),
    projectUuid = text(readJson(path.join(root, "package.json")).uuid);
  const manifestFile = path.join(root, "temp", "cocos-mcp", "connection.json");
  const active = new Set<Server>();
  const clients = new Clients(onClientsChanged);
  const presenceTimer = setInterval(() => clients.prune(), 1e3);
  presenceTimer.unref();
  const call = async (name: string, args: unknown, operationId?: string) => {
    try {
      validate(name, args);
      return result(await invoke(name, args, operationId));
    } catch (error) {
      return failure(error);
    }
  };
  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || "";
      if (
        !/^127\.0\.0\.1:\d+$/.test(host) ||
        Number(host.split(":")[1]) !== (server.address() as AddressInfo).port
      ) {
        res.writeHead(403).end();
        return;
      }
      if (req.headers.origin) {
        let origin: URL;
        try {
          origin = new URL(req.headers.origin);
        } catch {
          res.writeHead(403).end();
          return;
        }
        if (
          origin.protocol !== "http:" ||
          !["127.0.0.1", "localhost"].includes(origin.hostname) ||
          origin.port !== String((server.address() as AddressInfo).port)
        ) {
          res.writeHead(403).end();
          return;
        }
      }
      const auth = Buffer.from(req.headers.authorization || ""),
        expected = Buffer.from(`Bearer ${token}`);
      if (auth.length !== expected.length || !crypto.timingSafeEqual(auth, expected)) {
        res.writeHead(401).end();
        return;
      }
      const url = new URL(req.url || "/", `http://${host}`);
      if (url.pathname === "/health" && req.method === "GET") {
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            project: root,
            projectUuid,
            instance,
            clients: clients.list(),
            ...contract.metadata(),
          }),
        );
        return;
      }
      if (!["/mcp", "/call", "/clients", "/catalog"].includes(url.pathname)) {
        res.writeHead(404).end();
        return;
      }
      if (url.pathname === "/mcp" && req.method !== "POST") {
        res.writeHead(405, { Allow: "POST" }).end();
        return;
      }
      if (req.method !== "POST") {
        res.writeHead(405).end();
        return;
      }
      if (!String(req.headers["content-type"]).startsWith("application/json")) {
        res.writeHead(415).end();
        return;
      }
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      let body: Data;
      try {
        body = record(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        res.writeHead(400).end();
        return;
      }
      if (["/call", "/clients", "/catalog"].includes(url.pathname)) {
        assert(
          body.projectUuid === projectUuid && body.instance === instance,
          "PROJECT_MISMATCH",
          "Bridge identity does not match this project",
        );
        if (url.pathname === "/catalog") {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(contract.getCatalog()));
          return;
        }
        if (url.pathname === "/clients") {
          if (body.action === "disconnect") {
            clients.remove(text(record(body.client).id));
          } else {
            clients.touch(body.client, "stdio");
          }
          res.writeHead(204).end();
          return;
        }
        if (body.client) {
          clients.touch(body.client, "stdio");
        }
        const output = await call(
          text(body.name),
          record(body.args || {}) as Args,
          typeof body.operationId === "string" ? body.operationId : undefined,
        );
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(output));
        return;
      }
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: void 0,
        enableJsonResponse: true,
      });
      const mcp = createMcp(call);
      active.add(mcp);
      res.on("close", () => {
        active.delete(mcp);
        mcp.close().catch(() => {});
      });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
      if (body?.method === "initialize" && res.statusCode === 200) {
        const info = mcp.getClientVersion();
        if (info) {
          clients.touch(
            { id: `http:${info.name}:${info.version}`, name: info.name, version: info.version },
            "http",
          );
        }
      }
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(caught(error).code === "PROJECT_MISMATCH" ? 409 : 500, {
          "Content-Type": "application/json",
        });
      }
      if (!res.writableEnded) {
        res.end(JSON.stringify(failure(error)));
      }
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const manifest: Connection = {
    version: 2,
    project: root,
    projectUuid,
    instance,
    pid: process.pid,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    token,
    ...contract.metadata(),
  };
  if (writeManifest) {
    atomicJson(manifestFile, manifest);
  }
  return {
    manifest,
    clients,
    async close() {
      clearInterval(presenceTimer);
      for (const mcp of active) {
        await mcp.close();
      }
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      if (writeManifest) {
        try {
          if (readJson(manifestFile).instance === instance) {
            fs.unlinkSync(manifestFile);
          }
        } catch {}
      }
    },
  };
}
async function worker() {
  assert(process.send, "INVALID_LAUNCH", "Service must be started by the Creator extension");
  const project = process.argv[process.argv.indexOf("--project") + 1];
  const pending = new Map<
    string,
    {
      resolve: (value: Mutation) => void;
      reject: (error: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();
  process.on("message", (raw) => {
    const msg = ipc(raw);
    if (msg.kind !== "reply") {
      return;
    }
    const entry = pending.get(msg.id);
    if (!entry) {
      return;
    }
    pending.delete(msg.id);
    clearTimeout(entry.timer);
    if (msg.error) {
      entry.reject(new Fault(msg.error.code, msg.error.message, msg.error.details));
    } else {
      entry.resolve(msg.value || {});
    }
  });
  const invoke = (name: string, args: unknown, requestedId?: string) =>
    new Promise<Mutation>((resolve, reject) => {
      const id = requestedId || crypto.randomUUID();
      assert(
        typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id),
        "INVALID_OPERATION_ID",
        "Invalid operation ID",
      );
      assert(!pending.has(id), "OPERATION_PENDING", "Operation is already running", {
        operationId: id,
      });
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Fault(
            "OPERATION_PENDING",
            "Operation may still be running. Do not retry; query edit_history status.",
            { operationId: id },
          ),
        );
      }, 45e3);
      pending.set(id, { resolve, reject, timer });
      process.send!({ kind: "call", id, name, args });
    });
  const service = await startServer({
    project,
    invoke,
    onClientsChanged: (clients) => {
      if (process.connected) {
        process.send!({ kind: "clients", clients });
      }
    },
  });
  process.send!({
    kind: "ready",
    manifest: service.manifest,
    runtime: { path: process.execPath, version: process.versions.node },
  });
  let stopping = false;
  const stop = async () => {
    if (stopping) {
      return;
    }
    stopping = true;
    await service.close();
    process.exit(0);
  };
  process.on("disconnect", stop);
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
if (require.main === module) {
  worker().catch((error: unknown) => {
    process.stderr.write(`${caught(error).stack}
`);
    process.exitCode = 1;
  });
}
export { startServer };
