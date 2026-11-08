import type { DbReplies, EditorApi, SceneReplies, ScriptReplies } from "../types/editor";
import { Fault } from "../shared/errors";
import { unwrapSceneResult } from "../shared/scene-result";
export class EditorGateway {
  private pending = new Map<
    number,
    { channel: string; message: string; method?: string; started: string; outcomeUnknown: boolean }
  >();
  private nextRequest = 0;
  constructor(
    private editor: EditorApi,
    private timeoutMs = 25000,
  ) {}
  recovery() {
    return this.pending.size
      ? {
          ready: false,
          stable: false,
          stateObserved: false,
          reason: "EDITOR_RECOVERY_REQUIRED",
          nativeRequests: [...this.pending.values()],
          message:
            "A native request timed out. Its outcome is unknown; wait for it to settle or reload the extension before submitting more work.",
        }
      : null;
  }
  async req<T = unknown>(channel: string, message: string, ...args: unknown[]): Promise<T> {
    const recovery = this.recovery();
    if (recovery) {
      throw new Fault("EDITOR_RECOVERY_REQUIRED", recovery.message, recovery);
    }
    const id = ++this.nextRequest;
    const script =
      message === "execute-scene-script"
        ? (args[0] as { method?: unknown } | undefined)
        : undefined;
    const request = {
      channel,
      message,
      ...(typeof script?.method === "string" ? { method: script.method } : {}),
      started: new Date().toISOString(),
      outcomeUnknown: false,
    };
    const operation = this.editor.Message.request(channel, message, ...args);
    // Timing out an IPC does not cancel Creator's work. Keep a fence until the
    // native promise settles so rollback/restore cannot race an unknown write.
    void operation.then(
      () => this.pending.delete(id),
      () => this.pending.delete(id),
    );
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        operation as Promise<T>,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            request.outcomeUnknown = true;
            this.pending.set(id, request);
            reject(
              new Fault(
                "EDITOR_REQUEST_TIMEOUT",
                "Creator request timed out; do not repeat an unknown write",
                { ...request, timeoutMs: this.timeoutMs },
              ),
            );
          }, this.timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  scene<K extends keyof SceneReplies>(message: K, ...args: unknown[]): Promise<SceneReplies[K]>;
  scene(message: string, ...args: unknown[]): Promise<unknown>;
  scene(message: string, ...args: unknown[]): Promise<unknown> {
    return this.req("scene", message, ...args);
  }
  db<K extends keyof DbReplies>(message: K, ...args: unknown[]): Promise<DbReplies[K]>;
  db(message: string, ...args: unknown[]): Promise<unknown>;
  db(message: string, ...args: unknown[]): Promise<unknown> {
    return this.req("asset-db", message, ...args);
  }
  async script<K extends keyof ScriptReplies>(
    method: K,
    ...args: unknown[]
  ): Promise<ScriptReplies[K]> {
    return unwrapSceneResult(
      await this.req<ScriptReplies[K]>("scene", "execute-scene-script", {
        name: "cocos-mcp",
        method,
        args,
      }),
    );
  }
}
