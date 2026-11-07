import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListToolsResultSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { check, errorData, Fault, record, text } from "../shared/errors";
import type { Mutation } from "../shared/types";
import * as contract from "./contract";
import "./registry";
import type { Catalog, Connection, ToolDefinition } from "./types";
export function result(value: Mutation): CallToolResult {
  const { _image, ...data } = value;
  return { content: [{ type: "text", text: JSON.stringify(data) }, ...(_image ? [_image] : [])] };
}
export function failure(error: unknown): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: errorData(error) }) }],
  };
}
type Invoke = (name: string, args: unknown) => Promise<CallToolResult>;
interface Options {
  initialCatalog?: Catalog;
  catalog?: () => Promise<Catalog>;
}
export function createMcp(
  invoke: Invoke,
  options: Options = {},
): Server & {
  refreshCatalog(force: boolean): Promise<void>;
} {
  const initial = options.initialCatalog || contract.getCatalog(),
    server = new Server(
      { name: "cocos-mcp", version: initial.extensionVersion },
      { capabilities: { tools: { listChanged: true } }, instructions: initial.instructions },
    ) as Server & {
      refreshCatalog(force: boolean): Promise<void>;
    };
  let lastHash = initial.schemaHash;
  const catalog = async () => (options.catalog ? options.catalog() : contract.getCatalog());
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const current = await catalog();
    lastHash = current.schemaHash;
    return ListToolsResultSchema.parse({
      tools: current.tools,
      _meta: {
        extensionVersion: current.extensionVersion,
        schemaVersion: current.schemaVersion,
        schemaHash: current.schemaHash,
      },
    });
  });
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    try {
      return await invoke(req.params.name, req.params.arguments || {});
    } catch (error) {
      return failure(error);
    }
  });
  server.refreshCatalog = async (force) => {
    const current = await catalog();
    if (force || current.schemaHash !== lastHash) {
      lastHash = current.schemaHash;
      await server.sendToolListChanged();
    }
  };
  return server;
}
export async function fetchCatalog(manifest: Connection): Promise<Catalog> {
  const response = await fetch(manifest.url + "/catalog", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + manifest.token },
    body: JSON.stringify({ projectUuid: manifest.projectUuid, instance: manifest.instance }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Fault(
      "CONTRACT_MISMATCH",
      "Editor and bridge contracts differ; reload extension and reconnect",
      { status: response.status, bridge: contract.metadata() },
    );
  }
  const current = record(await response.json());
  check(
    Array.isArray(current.tools) &&
      typeof current.schemaHash === "string" &&
      contract.hash(current.tools) === current.schemaHash,
    "CONTRACT_MISMATCH",
    "Invalid tool catalog",
  );
  ListToolsResultSchema.parse({ tools: current.tools });
  for (const item of current.tools as unknown[]) {
    const tool = record(item);
    text(tool.name);
    text(tool.description);
  }
  return {
    ...current,
    tools: current.tools as ToolDefinition[],
    instructions: text(current.instructions),
    schemaHash: current.schemaHash,
    extensionVersion: text(current.extensionVersion),
    schemaVersion: Number(current.schemaVersion),
  };
}
