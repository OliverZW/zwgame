import * as crypto from "node:crypto";
import { assert, record } from "./errors";
import { fingerprint } from "./hash";
import type { Data, PageArgs } from "./types";
interface Stored {
  value: unknown;
  expires: number;
}
export class Results {
  private handles = new Map<string, Stored>();
  put(value: unknown): string {
    this.prune();
    const id = crypto.randomUUID();
    this.handles.set(id, { value, expires: Date.now() + 600000 });
    return id;
  }
  prune(): void {
    for (const [id, entry] of this.handles) {
      if (entry.expires < Date.now()) {
        this.handles.delete(id);
      }
    }
    while (this.handles.size >= 64) {
      this.handles.delete(this.handles.keys().next().value!);
    }
  }
  page(value: unknown, args: PageArgs = {}, meta: Data = {}): Data {
    this.prune();
    const handle = args.resultHandle;
    if (handle) {
      value = assert(
        this.handles.get(handle),
        "RESULT_EXPIRED",
        "Result expired; repeat the original read",
      ).value;
    }
    const items: unknown[] = Array.isArray(value)
      ? value
      : Object.entries((value && typeof value === "object" ? value : {}) as Data).map(
          ([path, value]) => ({
            path,
            value,
          }),
        );
    const key = fingerprint({ items, fields: args.fields });
    let offset = 0;
    if (args.cursor) {
      let cursor: Data;
      try {
        cursor = record(JSON.parse(Buffer.from(args.cursor, "base64url").toString()));
      } catch {
        throw new Error("INVALID_CURSOR: Invalid cursor");
      }
      assert(
        cursor.key === key && Number.isInteger(cursor.offset) && Number(cursor.offset) >= 0,
        "STALE_CURSOR",
        "Query changed; restart pagination",
      );
      offset = Number(cursor.offset);
    }
    const budget = args.maxBytes || 8192,
      limit = args.limit || 50,
      result: Data = { ...meta, items: [], total: items.length, hasMore: false },
      output: unknown[] = [];
    let count = 0;
    for (let i = offset; i < items.length && count < limit; i++) {
      let item = items[i];
      if (args.fields && item && typeof item === "object") {
        const obj = record(item);
        item = Object.fromEntries(
          args.fields.filter((k) => Object.hasOwn(obj, k)).map((k) => [k, obj[k]]),
        );
      }
      if (
        Buffer.byteLength(JSON.stringify({ ...result, items: [...output, item] })) >
        budget - 512
      ) {
        if (count) {
          break;
        }
        const text = JSON.stringify(item);
        item = {
          resultHandle: this.put({ text }),
          encoding: "json-text",
          length: text.length,
          hint: "Read editor_status with this resultHandle and cursor.",
        };
      }
      output.push(item);
      count++;
    }
    const next = offset + count;
    result.items = output;
    result.hasMore = next < items.length;
    if (result.hasMore) {
      result.cursor = Buffer.from(JSON.stringify({ key, offset: next })).toString("base64url");
    }
    if (handle) {
      result.resultHandle = handle;
    }
    return result;
  }
  read(args: PageArgs): Data {
    this.prune();
    const entry = assert(
      this.handles.get(args.resultHandle!),
      "RESULT_EXPIRED",
      "Result expired; repeat the original read",
    );
    if (
      entry.value &&
      typeof entry.value === "object" &&
      "text" in entry.value &&
      typeof entry.value.text === "string"
    ) {
      const text = entry.value.text,
        offset = args.cursor ? Number(args.cursor) : 0;
      assert(Number.isInteger(offset) && offset >= 0, "INVALID_CURSOR", "Expected text offset");
      let end = Math.min(text.length, offset + Math.floor(((args.maxBytes || 8192) - 512) / 6));
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) {
        end--;
      }
      return {
        text: text.slice(offset, end),
        encoding: "json-text",
        hasMore: end < text.length,
        ...(end < text.length ? { cursor: String(end) } : {}),
        resultHandle: args.resultHandle,
      };
    }
    return this.page(entry.value, args);
  }
  bounded<T extends Data>(value: T, args: PageArgs = {}): T | Data {
    if (Buffer.byteLength(JSON.stringify(value)) <= (args.maxBytes || 8192)) {
      return value;
    }
    return {
      resultHandle: this.put(value),
      hint: "Read editor_status with resultHandle; follow cursor until hasMore=false.",
    };
  }
}
