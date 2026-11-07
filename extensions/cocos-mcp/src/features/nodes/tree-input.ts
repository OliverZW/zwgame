import { validate } from "../../mcp/registry";
import { assert, record, safeParts } from "../../shared/errors";
import type { NodeTree } from "./types";
export function parseTree(value: unknown): NodeTree {
  validate("edit_nodes", { action: "create", tree: value });
  return value as NodeTree;
}
export function idOf(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (value && typeof value === "object") {
    const v = record(value);
    return typeof v.uuid === "string" ? v.uuid : typeof v.value === "string" ? v.value : undefined;
  }
  return undefined;
}
export function refs<T>(value: T, ids: Record<string, string>): T {
  if (typeof value === "string" && value.startsWith("$$")) {
    return value.slice(1) as T;
  }
  if (typeof value === "string" && value.startsWith("$")) {
    return assert(ids[value.slice(1)], "UNKNOWN_REFERENCE", "Unknown temporary reference", {
      reference: value,
    }) as T;
  }
  if (Array.isArray(value)) {
    return (value as unknown[]).map((v) => refs(v, ids)) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => {
        safeParts(k);
        return [k, refs(v, ids)];
      }),
    ) as T;
  }
  return value;
}
