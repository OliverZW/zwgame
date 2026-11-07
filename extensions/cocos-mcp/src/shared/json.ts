import * as fs from "node:fs";
import { record } from "./errors";
import type { Data } from "./types";
export function readJson(file: string): Data {
  return record(JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")));
}
export function parseJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}
