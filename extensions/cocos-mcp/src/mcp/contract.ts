import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { Fault, record, text } from "../shared/errors";
import type { Data } from "../shared/types";
import type { Catalog, ToolDefinition } from "./types";
const installationPath = fs.realpathSync(path.resolve(__dirname, ".."));
const runningVersion = text(
  record(JSON.parse(fs.readFileSync(path.join(installationPath, "package.json"), "utf8"))).version,
);
function buildFingerprint(): string | null {
  try {
    const digest = crypto.createHash("sha256");
    for (const file of ["main.js", "server.cjs", "bridge.cjs", "scene.js", "panel.js"]) {
      digest.update(file).update(fs.readFileSync(path.join(installationPath, "dist", file)));
    }
    return digest.digest("hex");
  } catch {
    return null;
  }
}
const runningBuild = buildFingerprint();
const schemaVersion = 3;
let catalog:
  | {
      tools: ToolDefinition[];
      instructions: string;
      schemaHash: string;
    }
  | undefined;
export function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value && typeof value === "object") {
    const obj = record(value);
    return Object.fromEntries(
      Object.keys(obj)
        .sort()
        .map((k) => [k, canonical(obj[k])]),
    );
  }
  return value;
}
export function hash(value: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical(value)) ?? "undefined")
    .digest("hex");
}
export function publish(api: { tools: ToolDefinition[]; instructions: string }): Catalog {
  const tools = JSON.parse(JSON.stringify(api.tools)) as ToolDefinition[];
  catalog = { tools, instructions: api.instructions, schemaHash: hash(tools) };
  return getCatalog();
}
export function metadata(): Data & {
  extensionVersion: string;
  schemaVersion: number;
  schemaHash: string | null;
} {
  let installedVersion: string | null = null;
  try {
    installedVersion = text(
      record(JSON.parse(fs.readFileSync(path.join(installationPath, "package.json"), "utf8")))
        .version,
    );
  } catch {}
  return {
    extensionVersion: runningVersion,
    installedVersion,
    schemaVersion,
    schemaHash: catalog?.schemaHash || null,
    installationPath,
    runningBuild,
    installedBuild: buildFingerprint(),
    reloadRequired: installedVersion !== runningVersion || buildFingerprint() !== runningBuild,
  };
}
export function getCatalog(): Catalog {
  if (!catalog) {
    throw new Fault("CONTRACT_UNAVAILABLE", "Tool contract has not been initialized");
  }
  return { ...metadata(), ...catalog, extensionVersion: runningVersion, schemaVersion };
}
