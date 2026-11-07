import * as fs from "node:fs";
import * as path from "node:path";
import { check, safeParts } from "../../shared/errors";
import { assetUrl, projectFile } from "../../shared/files";
import { parseJson } from "../../shared/json";
export interface ProjectInputDependencies {
  root: string;
}
export class ProjectInput {
  constructor(private deps: ProjectInputDependencies) {}
  input(file: string): unknown {
    if (file.startsWith("db://assets/")) {
      assetUrl(file);
      file = path.join("assets", file.slice("db://assets/".length));
    }
    const target = projectFile(this.deps.root, file);
    check(
      fs.statSync(target).size <= 16 * 1024 * 1024,
      "INPUT_TOO_LARGE",
      "JSON file exceeds 16 MiB",
    );
    const value = parseJson(fs.readFileSync(target, "utf8").replace(/^\uFEFF/, ""));
    const inspect = (v: unknown): void => {
      if (v && typeof v === "object") {
        for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
          safeParts(k);
          inspect(x);
        }
      }
    };
    inspect(value);
    return value;
  }
}
