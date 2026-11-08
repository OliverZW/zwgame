import Ajv from "ajv";
import { toolDefinitions as terrainDefinitions } from "../features/terrain/schema";
import { toolDefinitions as editorDefinitions } from "../editor/schema";
import { toolDefinitions as animationsDefinitions } from "../features/animations/schema";
import { toolDefinitions as assetsDefinitions } from "../features/assets/schema";
import type { NodeArgs } from "../features/nodes/requests";
import { toolDefinitions as nodesDefinitions } from "../features/nodes/schema";
import { toolDefinitions as prefabsDefinitions } from "../features/prefabs/schema";
import { toolDefinitions as previewDefinitions } from "../features/preview/schema";
import { toolDefinitions as scenesDefinitions } from "../features/scenes/schema";
import { fail, record } from "../shared/errors";
import type { RequestEnvelope } from "../shared/types";
import * as contract from "./contract";
import type { ToolDefinition } from "./types";
const ordered = new Map(
  [
    ...editorDefinitions,
    ...nodesDefinitions,
    ...scenesDefinitions,
    ...prefabsDefinitions,
    ...assetsDefinitions,
    ...previewDefinitions,
    ...animationsDefinitions,
    ...terrainDefinitions,
  ].map((tool) => [tool.name, tool]),
);
export const tools: ToolDefinition[] = [
  "editor_status",
  "find_nodes",
  "get_hierarchy",
  "inspect_properties",
  "edit_nodes",
  "edit_components",
  "set_properties",
  "manage_scene",
  "manage_prefab",
  "edit_prefab_overrides",
  "query_assets",
  "edit_asset_properties",
  "capture_prefab",
  "run_scene",
  "apply_edits",
  "edit_history",
  "manage_assets",
  "manage_animation",
  "manage_terrain",
].map((name) => ordered.get(name)!);
export const instructions =
  "Use UUIDs, not ambiguous names. Writes auto-save. Use expectedRevision. Query " +
  "operationId after timeouts; never resubmit unknown writes. Follow all result " +
  "pages. Prefab mcp-ref handles are asset-scoped; liveUuid is transient. " +
  "savedAssets identifies actual persistence; sourceAsset is separate. Animation " +
  "edits require expectedClipRevision and seconds; asset rollback is not scene " +
  "undo. Runtime assertions cover only supplied checks.";
const ajv = new Ajv({ strict: false, allErrors: true });
const validators = new Map(tools.map((tool) => [tool.name, ajv.compile(tool.inputSchema)]));
export function validate(name: string, args: unknown): void {
  const check = validators.get(name);
  if (!check) {
    fail("UNKNOWN_TOOL", "Unknown tool", { name });
  }
  if (!check(args)) {
    fail("INVALID_ARGUMENT", ajv.errorsText(check.errors), { errors: check.errors });
  }
}
export function isWrite(name: string, raw: unknown) {
  const a = record(raw) as RequestEnvelope & Pick<NodeArgs, "edits">;
  if (readOnly.has(name)) {
    return false;
  }
  if (name === "manage_animation" || name === "manage_terrain") {
    return a.action !== "get";
  }
  if (name === "manage_assets") {
    return a.action !== "read";
  }
  if (name === "capture_prefab") {
    return a.action === "delete";
  }
  if (name === "edit_history" && a.action === "status") {
    return false;
  }
  if (name === "edit_prefab_overrides" && a.action === "query") {
    return false;
  }
  if (name === "edit_asset_properties" && a.action === "get") {
    return false;
  }
  if (
    name === "run_scene" &&
    ["status", "logs", "inspect", "assert", "capture"].includes(a.action || "")
  ) {
    return false;
  }
  if (
    name === "edit_nodes" &&
    (a.edits || [a]).every((e) => ["select", "focus"].includes(e.action || ""))
  ) {
    return false;
  }
  return true;
}
const readOnly = new Set([
  "editor_status",
  "find_nodes",
  "get_hierarchy",
  "inspect_properties",
  "query_assets",
]);
contract.publish({ tools, instructions });
