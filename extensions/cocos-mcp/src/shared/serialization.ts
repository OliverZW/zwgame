import { check, record } from "./errors";
import { parseJson } from "./json";
import type { Data } from "./types";
export function objectTable(value: unknown): Data[] {
  const parsed = typeof value === "string" ? parseJson(value) : value;
  check(Array.isArray(parsed), "UNSUPPORTED_SERIALIZATION", "Expected Creator object table");
  return (parsed as unknown[]).map((row) =>
    row === null ? {} : record(row, "UNSUPPORTED_SERIALIZATION"),
  );
}
export function tableReference(table: Data[], value: unknown): Data | undefined {
  if (value == null) {
    return undefined;
  }
  const ref = record(value, "UNSUPPORTED_SERIALIZATION");
  check(
    Number.isInteger(ref.__id__) && Number(ref.__id__) >= 0 && Number(ref.__id__) < table.length,
    "UNSUPPORTED_SERIALIZATION",
    "Invalid object table reference",
  );
  return table[Number(ref.__id__)];
}
