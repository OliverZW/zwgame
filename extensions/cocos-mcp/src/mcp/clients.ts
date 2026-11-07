import { record } from "../shared/errors";
import type { ClientInfo } from "./types";
export class Clients {
  private entries = new Map<
    string,
    ClientInfo & {
      transport: string;
      lastSeen: number;
    }
  >();
  constructor(
    private onChange: (clients: ClientInfo[]) => void = () => {},
    private now: () => number = Date.now,
  ) {}
  touch(input: unknown, transport: string): void {
    if (!input || typeof input !== "object") {
      return;
    }
    const c = record(input);
    if (typeof c.id !== "string" || !c.id || typeof c.name !== "string") {
      return;
    }
    this.entries.set(c.id.slice(0, 100), {
      id: c.id.slice(0, 100),
      name: c.name.slice(0, 120) || "未命名客户端",
      version: String(c.version || "").slice(0, 80),
      ...(Number.isSafeInteger(c.processId) && Number(c.processId) > 0
        ? { processId: Number(c.processId) }
        : {}),
      transport,
      lastSeen: this.now(),
    });
    while (this.entries.size > 128) {
      this.entries.delete(this.entries.keys().next().value!);
    }
    this.onChange(this.list());
  }
  remove(id: string): void {
    if (this.entries.delete(id)) {
      this.onChange(this.list());
    }
  }
  prune(): void {
    let changed = false;
    for (const [id, c] of this.entries) {
      if (this.now() - c.lastSeen > (c.transport === "stdio" ? 25000 : 90000)) {
        this.entries.delete(id);
        changed = true;
      }
    }
    if (changed) {
      this.onChange(this.list());
    }
  }
  list(): ClientInfo[] {
    return [...this.entries.values()].map((c) => ({
      ...c,
      state: c.transport === "stdio" ? "connected" : "recent",
    }));
  }
}
