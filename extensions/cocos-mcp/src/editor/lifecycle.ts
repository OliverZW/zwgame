import type { ChildProcess } from "node:child_process";
import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import * as contract from "../mcp/contract";
import { ipc } from "../mcp/ipc";
import type { ClientInfo, Connection } from "../mcp/types";
import { caught, errorData, record } from "../shared/errors";
import { atomicJson } from "../shared/files";
import { readJson } from "../shared/json";
import type { Data } from "../shared/types";
import type { OperationCoordinator } from "./adapter";
import { createAdapter } from "./composition";
export interface PanelStatus extends Data {
  phase: string;
  running: boolean;
  clients: ClientInfo[];
  project: string;
  url: string | null;
  error: string | null;
  nodePath: string;
  resolvedNodePath: string | null;
  nodeVersion: string | null;
  version: string;
}
let child: ChildProcess | null = null,
  adapter: OperationCoordinator | null = null,
  manifest: Connection | null = null,
  lastError: string | null = null,
  starting: Promise<PanelStatus> | null = null,
  watchReload: ((current: fs.Stats, previous: fs.Stats) => void) | undefined,
  phase = "stopped",
  clients: ClientInfo[] = [],
  runtime: {
    path: string;
    version?: string;
  } | null = null;
function root(): string {
  return Editor.Project.path;
}
function directory(): string {
  return path.join(root(), "temp", "cocos-mcp");
}
function config(): Data {
  try {
    return readJson(path.join(directory(), "settings.json"));
  } catch {
    return {};
  }
}
function nodeRuntime(explicit?: string): string {
  const settings = config(),
    name = process.platform === "win32" ? "node.exe" : "node";
  const candidates = [
    explicit,
    settings.nodePath,
    process.env.COCOS_MCP_NODE,
    ...String(process.env.PATH || "")
      .split(path.delimiter)
      .map((p) => path.join(p.replace(/^"|"$/g, ""), name)),
  ].filter((x): x is string => typeof x === "string" && !!x);
  for (const candidate of candidates) {
    const value = spawnSync(candidate, ["-p", "process.versions.node"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    });
    if (value.status === 0 && parseInt(value.stdout, 10) >= 20) {
      return candidate;
    }
  }
  throw new Error("Node.js >=20 not found. Set Node executable in Cocos MCP panel.");
}
function log(value: unknown): void {
  fs.mkdirSync(directory(), { recursive: true });
  fs.appendFileSync(
    path.join(directory(), "extension.log"),
    new Date().toISOString() + " " + String(value) + "\n",
  );
}
async function start(): Promise<PanelStatus> {
  if (manifest && child?.connected) {
    return status();
  }
  if (starting) {
    return starting;
  }
  starting = (async () => {
    phase = "starting";
    clients = [];
    runtime = null;
    lastError = null;
    const node = nodeRuntime();
    adapter?.dispose();
    const activeOperationCoordinator = (adapter = createAdapter(Editor, root()));
    const worker = (child = spawn(node, [path.join(__dirname, "server.cjs"), "--project", root()], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    }));
    worker.stdout?.on("data", (data: Buffer) => log(data.toString()));
    worker.stderr?.on("data", (data: Buffer) => log(data.toString()));
    worker.on("message", async (raw) => {
      try {
        const msg = ipc(raw);
        if (msg.kind === "clients") {
          if (child === worker) {
            clients = msg.clients;
          }
          return;
        }
        if (msg.kind !== "call") {
          return;
        }
        try {
          const value = await activeOperationCoordinator.execute(msg.name, msg.args, msg.id);
          if (worker.connected) {
            worker.send({ kind: "reply", id: msg.id, value });
          }
        } catch (error) {
          log(caught(error).stack);
          if (worker.connected) {
            worker.send({ kind: "reply", id: msg.id, error: errorData(error) });
          }
        }
      } catch (error) {
        log(caught(error).stack);
      }
    });
    worker.on("exit", (code) => {
      if (child === worker) {
        manifest = null;
        child = null;
        clients = [];
        if (phase !== "stopping") {
          phase = code ? "failed" : "stopped";
        }
        if (code) {
          lastError = "Service exited (" + code + "); see temp/cocos-mcp/extension.log";
        }
      }
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        worker.kill();
        reject(new Error("MCP service startup timeout"));
      }, 15000);
      worker.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      worker.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error("MCP service exited before ready (" + code + ")"));
      });
      const ready = (raw: unknown) => {
        try {
          const msg = ipc(raw);
          if (msg.kind === "ready") {
            manifest = msg.manifest;
            runtime = msg.runtime || { path: node };
            phase = "running";
            clearTimeout(timer);
            worker.removeListener("message", ready);
            resolve();
          }
        } catch (error) {
          clearTimeout(timer);
          reject(error);
        }
      };
      worker.on("message", ready);
    });
    return status();
  })()
    .catch((error: unknown) => {
      phase = "failed";
      lastError = caught(error).message;
      log(caught(error).stack);
      throw error;
    })
    .finally(() => {
      starting = null;
    });
  return starting;
}
async function stop(): Promise<PanelStatus> {
  if (starting) {
    try {
      await starting;
    } catch {}
  }
  phase = "stopping";
  const worker = child;
  manifest = null;
  clients = [];
  if (worker) {
    if (worker.connected) {
      worker.disconnect();
    }
    await new Promise<void>((resolve) => {
      if (worker.exitCode !== null) {
        return resolve();
      }
      const timer = setTimeout(() => {
        worker.kill();
        resolve();
      }, 3000);
      worker.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  adapter?.dispose();
  adapter = null;
  phase = "stopped";
  lastError = null;
  return status();
}
function status(): PanelStatus {
  const nodePath = config().nodePath;
  return {
    phase,
    running: phase === "running" && !!manifest,
    clients: phase === "running" ? clients : [],
    project: root(),
    url: manifest ? manifest.url + "/mcp" : null,
    error: lastError,
    nodePath: typeof nodePath === "string" && nodePath ? nodePath : "(auto)",
    resolvedNodePath: runtime?.path || null,
    nodeVersion: runtime?.version || null,
    version: Editor.App.version,
    ...contract.metadata(),
  };
}
function clientConfig(kind = "stdio"): Data {
  const entry =
    kind === "http" && manifest
      ? { url: manifest.url + "/mcp", headers: { Authorization: "Bearer " + manifest.token } }
      : { command: nodeRuntime(), args: [path.join(__dirname, "bridge.cjs"), "--project", root()] };
  return { mcpServers: { cocos: entry } };
}
export function load(): void {
  start().catch((error: unknown) => console.error("[Cocos MCP]", caught(error).message));
  if (fs.existsSync(path.join(__dirname, "../.development"))) {
    const file = path.join(__dirname, ".reload");
    watchReload = async (current, previous) => {
      if (current.mtimeMs === previous.mtimeMs) {
        return;
      }
      fs.unwatchFile(file, watchReload);
      const extensionPath = path.resolve(__dirname, "..");
      try {
        await Editor.Package.disable(extensionPath);
        await Editor.Package.enable(extensionPath);
      } catch (error) {
        console.error("[Cocos MCP reload]", error);
      }
    };
    fs.watchFile(file, { interval: 1000, persistent: false }, watchReload);
  }
}
export async function unload(): Promise<PanelStatus> {
  if (watchReload) {
    fs.unwatchFile(path.join(__dirname, ".reload"), watchReload);
  }
  return stop();
}
export const methods = {
  openPanel() {
    Editor.Panel.open("cocos-mcp");
  },
  start,
  stop,
  status,
  clientConfig,
  async configure(value: unknown) {
    const settings = record(value);
    await stop();
    atomicJson(path.join(directory(), "settings.json"), {
      nodePath: typeof settings.nodePath === "string" ? settings.nodePath : "",
    });
    return start();
  },
};
