import { validate } from "../../mcp/registry";
import { check, record, text } from "../../shared/errors";
import type { NodeArgs } from "./requests";
import type { Operation } from "./types";
export function operationsFrom(value: unknown): Operation[] {
  check(
    Array.isArray(value) && value.length > 0 && value.length <= 10000,
    "INVALID_ARGUMENT",
    "operations must contain 1..10000 edits",
  );
  return (value as unknown[]).map((item) => {
    const op = record(item),
      tool = text(op.tool),
      args = record(op.args) as NodeArgs;
    check(
      ["edit_nodes", "edit_components", "set_properties"].includes(tool),
      "INVALID_BATCH_TOOL",
      "Only node/component/property edits are transactional",
    );
    validate(tool, args);
    return { tool, args, ...(op.id !== undefined ? { id: text(op.id) } : {}) };
  });
}
