import { check, record, text } from "../shared/errors";
import type { RequestEnvelope as Args, Mutation } from "../shared/types";
import type { ClientInfo, Connection, IpcMessage } from "./types";
export function connectionData(value: unknown): Connection {
  const v = record(value);
  return {
    ...v,
    project: text(v.project),
    projectUuid: text(v.projectUuid),
    instance: text(v.instance),
    url: text(v.url),
    token: text(v.token),
  };
}
export function ipc(value: unknown): IpcMessage {
  const v = record(value);
  if (v.kind === "call") {
    return { kind: "call", id: text(v.id), name: text(v.name), args: record(v.args) as Args };
  }
  if (v.kind === "reply") {
    const error = v.error ? record(v.error) : undefined;
    return {
      kind: "reply",
      id: text(v.id),
      value: v.value ? (record(v.value) as Mutation) : undefined,
      error: error
        ? {
            code: text(error.code),
            message: text(error.message),
            details: error.details ? record(error.details) : {},
          }
        : undefined,
    };
  }
  if (v.kind === "clients") {
    check(Array.isArray(v.clients), "INVALID_IPC", "clients must be array");
    return {
      kind: "clients",
      clients: v.clients.map((item: unknown) => {
        const c = record(item);
        return { ...c, id: text(c.id), name: text(c.name) } as ClientInfo;
      }),
    };
  }
  check(v.kind === "ready", "INVALID_IPC", "Unknown message kind");
  const runtime = v.runtime ? record(v.runtime) : undefined;
  return {
    kind: "ready",
    manifest: connectionData(v.manifest),
    runtime: runtime
      ? {
          path: text(runtime.path),
          version: typeof runtime.version === "string" ? runtime.version : undefined,
        }
      : undefined,
  };
}
