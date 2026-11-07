import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { assert } from "./errors";
export function projectFile(root: string, file: string, { exists = true } = {}): string {
  const base = fs.realpathSync(root),
    target = path.resolve(base, file);
  const inside = (candidate: string) =>
    candidate === base ||
    (!path.relative(base, candidate).startsWith("..") &&
      !path.isAbsolute(path.relative(base, candidate)));
  assert(
    target !== base && inside(target),
    "PATH_OUTSIDE_PROJECT",
    "File must be inside this project",
  );
  let ancestor = target;
  while (!fs.existsSync(ancestor)) {
    ancestor = path.dirname(ancestor);
  }
  assert(inside(fs.realpathSync(ancestor)), "PATH_OUTSIDE_PROJECT", "Symlink escapes this project");
  if (exists) {
    assert(fs.existsSync(target), "FILE_NOT_FOUND", "Project file does not exist", { file });
  }
  return target;
}
export function assetUrl(url: string, suffix?: string): string {
  assert(
    typeof url === "string" &&
      url.startsWith("db://assets/") &&
      !url.includes("\\") &&
      !url.includes("%"),
    "INVALID_ASSET_URL",
    "Use db://assets/...",
  );
  assert(
    url
      .slice(12)
      .split("/")
      .every((p) => p && p !== "." && p !== ".."),
    "INVALID_ASSET_URL",
    "Invalid asset path",
  );
  if (suffix) {
    assert(url.endsWith(suffix), "INVALID_ASSET_URL", "Expected " + suffix);
  }
  return url;
}
export function atomicJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + "." + crypto.randomUUID() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}
