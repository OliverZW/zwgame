import * as fs from "node:fs";
import type { PersistenceChanges } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import { hash } from "../../mcp/contract";
import { caught, check, record, text } from "../../shared/errors";
import { projectFile } from "../../shared/files";
import type { Results } from "../../shared/results";
import type { Data, Mutation } from "../../shared/types";
import type { AssetArgs } from "../assets/requests";
import type { Assets } from "../assets/service";
import { atDump, describe, encode, plain } from "../nodes/properties-codec";
import type { Dump } from "../nodes/types";
import type { MaterialDump } from "./types";
export interface MaterialContext {
  asset: Assets["asset"];
  db: EditorGateway["db"];
  persistence: PersistenceChanges | null;
  results: Results;
  root: string;
  scene: EditorGateway["scene"];
  waitAssets: Assets["waitAssets"];
}
const escape = (v: string) => v.replace(/~/g, "~0").replace(/\//g, "~1");
interface Item {
  path: string;
  legacyPath: string;
  name: string;
  dump: Dump;
}
function entries(material: MaterialDump): Item[] {
  const out: Item[] = [];
  for (const [passIndex, pass] of (material.data[material.technique]?.passes || []).entries()) {
    for (const group of ["props", "defines"] as const) {
      const names = new Set<string>();
      for (const [index, dump] of (pass[group] || []).entries()) {
        const name = text(dump.name, "material parameter name");
        check(!names.has(name), "AMBIGUOUS_PROPERTY", "Duplicate material parameter", {
          pass: passIndex,
          group,
          name,
        });
        names.add(name);
        out.push({
          path: "/passes/" + passIndex + "/" + group + "/" + escape(name),
          legacyPath:
            "data." + material.technique + ".passes." + passIndex + "." + group + "." + index,
          name,
          dump,
        });
      }
    }
  }
  return out;
}
function target(
  material: MaterialDump,
  path: string,
): {
  dump: Dump;
  path: string;
} {
  const found = entries(material).find((i) => i.path === path || i.legacyPath === path);
  if (found) {
    return { dump: found.dump, path: found.path };
  }
  check(!path.startsWith("/"), "PROPERTY_NOT_FOUND", "Material parameter not found", { path });
  return { dump: atDump(material, path), path };
}
async function validateReference(
  adapter: MaterialContext,
  dump: Dump,
  value: unknown,
): Promise<void> {
  const type = dump.type || "";
  const resource = /Texture|SpriteFrame|RenderTexture/.test(type);
  if (value === null) {
    check(
      resource || plain(dump) === null,
      "TYPE_MISMATCH",
      "Only nullable resource fields accept null",
    );
    return;
  }
  if (value && typeof value === "object" && Object.hasOwn(value, "uuid")) {
    check(resource, "TYPE_MISMATCH", "Property is not a texture resource", { type });
    const uuid = text(record(value).uuid, "texture uuid"),
      info = await adapter.asset(uuid);
    const expected = type.startsWith("cc.") ? type : "cc." + type;
    check(
      info.type === expected || info.extends?.includes(expected),
      "TYPE_MISMATCH",
      "Resource type does not match material property",
      { expected, actual: info.type },
    );
  }
}
export async function materialProperties(
  adapter: MaterialContext,
  a: AssetArgs,
  meta: Data,
): Promise<Mutation> {
  const info = await adapter.asset(a.asset, a.action === "set");
  check(
    info.type === "cc.Material" || info.extends?.includes("cc.Material"),
    "TYPE_MISMATCH",
    "Expected cc.Material",
    { actual: info.type },
  );
  const file = projectFile(adapter.root, info.file || (await adapter.db("query-path", info.uuid)));
  const before = fs.readFileSync(file, "utf8");
  const initial = await adapter.scene("query-material", info.uuid);
  check(
    initial && Array.isArray(initial.data),
    "MATERIAL_UNAVAILABLE",
    "Creator did not provide a material description",
  );
  if (a.action === "get") {
    const items: Data[] = [
      { path: "effect", value: initial.effect },
      { path: "technique", value: initial.technique },
      ...entries(initial).map((i) => ({
        path: i.path,
        legacyPath: i.legacyPath,
        name: i.name,
        value: plain(i.dump),
        ...(a.includeSchema ? { schema: describe(i.dump) } : {}),
      })),
    ];
    return adapter.results.page(
      a.paths
        ? items.filter(
            (i) =>
              a.paths!.includes(String(i.path)) ||
              a.paths!.includes(String(i.legacyPath)) ||
              a.paths!.includes(String(i.name)),
          )
        : items,
      a,
      {
        ...meta,
        uuid: info.uuid,
        effect: initial.effect,
        technique: initial.technique,
        addressFormat: "JSON Pointer /passes/<index>/props|defines/<escaped-name>",
      },
    );
  }
  check(a.action === "set" && a.edits?.length, "MISSING_ARGUMENT", "Material set requires edits");
  const material = JSON.parse(JSON.stringify(initial)) as MaterialDump;
  const expected = new Map<string, unknown>();
  for (const e of a.edits) {
    const key = text(e.path, "material property path");
    if (key === "effect") {
      const name = text(e.value, "effect"),
        data = await adapter.scene("query-effect", name);
      check(Array.isArray(data) && data.length, "INVALID_EFFECT", "Effect is unavailable");
      material.effect = name;
      material.technique = 0;
      material.data = data;
      expected.clear();
      expected.set("effect", name);
      expected.set("technique", 0);
    } else if (key === "technique") {
      check(
        typeof e.value === "number" &&
          Number.isInteger(e.value) &&
          e.value >= 0 &&
          e.value < material.data.length,
        "OUT_OF_RANGE",
        "Technique index out of range",
      );
      material.technique = e.value;
      for (const k of expected.keys()) {
        if (k !== "effect") {
          expected.delete(k);
        }
      }
      expected.set("technique", e.value);
    } else {
      const t = target(material, key);
      await validateReference(adapter, t.dump, e.value);
      Object.assign(t.dump, encode(t.dump, e.value));
      expected.set(t.path, plain(t.dump));
    }
  }
  if (hash(material) === hash(initial)) {
    return { uuid: info.uuid, modified: 0, noOp: true, verified: true, effectiveChanges: [] };
  }
  check(
    fs.readFileSync(file, "utf8") === before,
    "ASSET_REVISION_CONFLICT",
    "Material changed while preparing edit",
  );
  try {
    check(
      (await adapter.scene("apply-material", info.uuid, material)) !== false,
      "MATERIAL_REJECTED",
      "Creator rejected material",
    );
    await adapter.waitAssets();
    await adapter.db("reimport-asset", info.url);
    await adapter.waitAssets();
    const actual = await adapter.scene("query-material", info.uuid),
      changes: Data[] = [];
    for (const [key, wanted] of expected) {
      const got =
        key === "effect"
          ? actual.effect
          : key === "technique"
            ? actual.technique
            : plain(target(actual, key).dump);
      check(
        hash(got) === hash(wanted),
        "MATERIAL_VALUE_REJECTED",
        "Material value did not survive reimport",
        { path: key, requested: wanted, actual: got },
      );
      changes.push({ path: key, requested: wanted, actual: got });
    }
    adapter.persistence?.saved.add(info.uuid);
    return {
      uuid: info.uuid,
      modified: changes.filter((e) => {
        try {
          return (
            hash(e.actual) !==
            hash(
              e.path === "effect"
                ? initial.effect
                : e.path === "technique"
                  ? initial.technique
                  : plain(target(initial, String(e.path)).dump),
            )
          );
        } catch {
          return true;
        }
      }).length,
      verified: true,
      effectiveChanges: changes,
    };
  } catch (value) {
    const error = caught(value);
    try {
      await adapter.db("save-asset", info.url, before);
      await adapter.waitAssets();
      error.details = { ...error.details, rolledBack: fs.readFileSync(file, "utf8") === before };
    } catch (rollback) {
      error.details = {
        ...error.details,
        rolledBack: false,
        rollbackError: caught(rollback).message,
      };
    }
    throw error;
  }
}
