import type { Data, ErrorInfo } from "./types";
export class Fault extends Error {
  constructor(
    public code: string,
    message: string,
    public details: Data = {},
  ) {
    super(message);
    this.name = "Fault";
  }
}
export function fail(code: string, message: string, details: Data = {}): never {
  throw new Fault(code, message, details);
}
export function assert<T>(
  value: T,
  code: string,
  message: string,
  details: Data = {},
): NonNullable<T> {
  if (!value) {
    fail(code, message, details);
  }
  return value as NonNullable<T>;
}
export function record(value: unknown, code = "TYPE_MISMATCH"): Data {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(code, "Expected an object");
  }
  return value as Data;
}
export function text(value: unknown, label = "value"): string {
  if (typeof value !== "string" || !value) {
    fail("MISSING_ARGUMENT", label + " must be a nonempty string");
  }
  return value;
}
export function finite(value: unknown, label = "value"): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail("TYPE_MISMATCH", label + " must be finite");
  }
  return value;
}
export function safeParts(value: string): string[] {
  const parts = String(value).split(".");
  assert(
    parts.every((k) => k && !["__proto__", "prototype", "constructor"].includes(k)),
    "INVALID_PATH",
    "Invalid property path",
  );
  return parts;
}
export function errorData(error: unknown): ErrorInfo {
  const raw = error instanceof Error ? error : new Error(String(error));
  const extra = raw as Error & {
    code?: unknown;
    details?: unknown;
  };
  const symbolic = /^([A-Z_]+):/.exec(raw.message)?.[1];
  const code = typeof extra.code === "string" ? extra.code : symbolic || "EDITOR_ERROR";
  return {
    code,
    message: raw.message,
    ...(extra.details && typeof extra.details === "object"
      ? { details: record(extra.details) }
      : {}),
    ...(typeof extra.code === "number"
      ? { details: { nativeCode: extra.code, original: extra.details } }
      : {}),
  };
}
export function caught(error: unknown): Fault {
  if (error instanceof Fault) {
    return error;
  }
  const e = errorData(error);
  const wrapped = new Fault(e.code, e.message, e.details);
  if (error instanceof Error) {
    wrapped.name = error.name;
    wrapped.stack = error.stack;
  }
  return wrapped;
}
export function check(
  value: unknown,
  code: string,
  message: string,
  details: Data = {},
): asserts value {
  if (!value) {
    fail(code, message, details);
  }
}
export function stringValue(value: unknown): string {
  check(typeof value === "string", "TYPE_MISMATCH", "Expected a string");
  return value;
}
