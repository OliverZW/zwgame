import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { assert, caught } from "../shared/errors";
import { readJson } from "../shared/json";
import * as contract from "./contract";
import { connectionData } from "./ipc";
import { createMcp, fetchCatalog, result } from "./transport";
import type { Catalog, ClientInfo, Connection } from "./types";
function projectRoot() {
  const index = process.argv.indexOf("--project");
  return fs.realpathSync(
    index >= 0 ? process.argv[index + 1] : path.resolve(__dirname, "../../.."),
  );
}
function connection(project: string): Connection {
  const manifest = connectionData(
    readJson(path.join(project, "temp", "cocos-mcp", "connection.json")),
  );
  const url = new URL(manifest.url);
  assert(
    url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      url.port &&
      !url.username &&
      !url.password &&
      url.pathname === "/",
    "INVALID_CONNECTION",
    "Connection must use a local loopback endpoint",
  );
  assert(
    fs.realpathSync(manifest.project) === project &&
      manifest.projectUuid === readJson(path.join(project, "package.json")).uuid,
    "PROJECT_MISMATCH",
    "Connection belongs to another project",
  );
  return manifest;
}
async function forward(
  project: string,
  name: string,
  args: unknown,
  client?: ClientInfo,
): Promise<CallToolResult> {
  let manifest: Connection;
  try {
    manifest = connection(project);
  } catch (errorValue) {
    const error = caught(errorValue);
    if (error.code !== "ENOENT") {
      throw error;
    }
    if (name === "editor_status") {
      return result({
        ready: false,
        code: "EDITOR_OFFLINE",
        ...contract.metadata(),
        message: "Open this project in Creator and enable Cocos MCP",
      });
    }
    throw Object.assign(new Error("Creator is offline"), { code: "EDITOR_OFFLINE" });
  }
  const operationId = crypto.randomUUID();
  let response: Response;
  try {
    response = await fetch(manifest.url + "/call", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + manifest.token },
      body: JSON.stringify({
        name,
        args,
        operationId,
        projectUuid: manifest.projectUuid,
        instance: manifest.instance,
        client,
      }),
      signal: AbortSignal.timeout(55000),
    });
  } catch (errorValue) {
    const error = caught(errorValue);
    throw Object.assign(
      new Error("Editor connection ended; query this operation before repeating a write"),
      {
        code: error.name === "TimeoutError" ? "TRANSPORT_TIMEOUT" : "EDITOR_OFFLINE",
        details: { operationId, projectUuid: manifest.projectUuid },
      },
    );
  }
  assert(response.ok, "CONNECTION_REJECTED", "Editor rejected the project connection", {
    status: response.status,
    operationId,
  });
  return CallToolResultSchema.parse(await response.json());
}
async function main() {
  const project = projectRoot();
  let identity: ClientInfo | undefined,
    timer: NodeJS.Timeout | undefined,
    closed = false;
  const catalog = async (): Promise<Catalog> => {
    let manifest: Connection;
    try {
      manifest = connection(project);
    } catch (errorValue) {
      const error = caught(errorValue);
      if (error.code === "ENOENT") {
        return contract.getCatalog();
      }
      throw error;
    }
    // An online incompatible service must be reported, never masked with old tools.
    return fetchCatalog(manifest);
  };
  const initialCatalog = await catalog();
  const server = createMcp((name, args) => forward(project, name, args, identity), {
    initialCatalog,
    catalog,
  });
  const presence = async (action = "heartbeat") => {
    if (!identity) {
      return;
    }
    try {
      const manifest = connection(project);
      await fetch(manifest.url + "/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + manifest.token },
        body: JSON.stringify({
          projectUuid: manifest.projectUuid,
          instance: manifest.instance,
          client: identity,
          action,
        }),
        signal: AbortSignal.timeout(2000),
      });
      if (action !== "disconnect") {
        await server.refreshCatalog(false);
      }
    } catch (errorValue) {
      const error = caught(errorValue);
      if (error.code === "CONTRACT_MISMATCH") {
        process.stderr.write("cocos-mcp contract mismatch; reload the extension and reconnect\n");
      }
    }
  };
  server.oninitialized = () => {
    identity = {
      name: server.getClientVersion()?.name || "MCP client",
      version: server.getClientVersion()?.version,
      id: crypto.randomUUID(),
      processId: process.pid,
    };
    presence();
    server
      .refreshCatalog(true)
      .catch((error: unknown) => process.stderr.write(caught(error).message + "\n"));
    timer = setInterval(() => presence(), 5000);
    timer.unref();
  };
  const cleanup = async () => {
    if (closed) {
      return;
    }
    closed = true;
    clearInterval(timer);
    await presence("disconnect");
  };
  server.onclose = cleanup;
  process.stdin.once("end", cleanup);
  process.stdin.once("close", cleanup);
  process.once("SIGTERM", () => cleanup().finally(() => process.exit(0)));
  process.once("SIGINT", () => cleanup().finally(() => process.exit(0)));
  await server.connect(new StdioServerTransport());
}
if (require.main === module) {
  main().catch((error: unknown) => {
    process.stderr.write(caught(error).stack + "\n");
    process.exitCode = 1;
  });
}
export { forward };
