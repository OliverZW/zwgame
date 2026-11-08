import * as fs from "node:fs";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { AnimationContext } from "../animations/service";
import type { State } from "../../editor/types";
import { hash } from "../../mcp/contract";
import { caught, check, text } from "../../shared/errors";
import { projectFile } from "../../shared/files";
import type { Mutation } from "../../shared/types";
import {
  change,
  createData,
  decode,
  dimensions,
  encode,
  MAX_BYTES,
  region,
  type TerrainData,
} from "./data";
import type { TerrainArgs } from "./requests";
export async function manageTerrain(
  ctx: AnimationContext,
  a: TerrainArgs,
  state: State,
): Promise<Mutation> {
  if (a.action === "create") {
    const url = text(a.url, "url");
    await ctx.newUrl(url, ".terrain");
    let data = createData(a.config);
    for (const c of a.changes || []) data = change(data, c);
    await textures(ctx, data.layers);
    const file = projectFile(ctx.root, path.join("assets", url.slice("db://assets/".length)), {
        exists: false,
      }),
      bytes = encode(data);
    // Binary source; let asset-db import it, never write library caches or metadata.
    fs.writeFileSync(file, bytes, { flag: "wx" });
    try {
      await ctx.db("refresh-asset", url);
      await ctx.waitAssets();
      const info = await ctx.asset(url, true);
      check(
        info.type === "cc.TerrainAsset",
        "TYPE_MISMATCH",
        "Terrain importer did not produce cc.TerrainAsset",
      );
      check(
        fs.readFileSync(file).equals(bytes),
        "ASSET_WRITE_REJECTED",
        "Terrain source changed during import",
      );
      const imported = await verifyImportedTerrain(ctx, info.uuid, data);
      ctx.persistence?.saved.add(info.uuid);
      return {
        uuid: info.uuid,
        url,
        modified: 1,
        terrainRevision: hash(bytes.toString("base64")),
        verified: true,
        config: imported.config,
        verificationScope: "imported-config-and-buffer-sizes",
      };
    } catch (e) {
      const error = caught(e);
      error.details = {
        ...error.details,
        createdSource: url,
        recovery: "Inspect asset-db import state before retrying; source was retained",
      };
      throw error;
    }
  }
  const info = await ctx.asset(a.asset, a.action !== "get");
  check(
    info.type === "cc.TerrainAsset" && info.url.endsWith(".terrain") && !info.isSubAsset,
    "TYPE_MISMATCH",
    "Expected a standalone .terrain asset",
  );
  if (a.action === "delete") {
    await ctx.script("terrainWriteGuard", info.uuid);
    const deleted = await ctx.deleteAsset(info, a.force, state, ".terrain");
    ctx.persistence?.deleted.add(info.uuid);
    return deleted;
  }
  if (a.action === "copy") {
    const url = text(a.url, "url");
    await ctx.newUrl(url, ".terrain");
    await ctx.db("copy-asset", info.url, url);
    await ctx.waitAssets();
    const result = await ctx.asset(url, true);
    ctx.persistence?.saved.add(result.uuid);
    return { uuid: result.uuid, url, modified: 1 };
  }
  if (a.action === "bind") {
    const node = text(a.node, "node");
    return ctx.batch([
      {
        tool: "edit_components",
        args: {
          edits: [
            {
              action: "add",
              node,
              type: "cc.Terrain",
              properties: { _asset: { uuid: info.uuid } },
            },
          ],
        },
      },
    ]);
  }
  const file = projectFile(ctx.root, info.file || (await ctx.db("query-path", info.uuid)));
  check(fs.statSync(file).size <= MAX_BYTES, "INPUT_TOO_LARGE", "Terrain exceeds 32 MiB");
  const before = fs.readFileSync(file),
    terrainRevision = hash(before.toString("base64"));
  let data = decode(before);
  const d = dimensions(data),
    meta = { uuid: info.uuid, url: info.url, terrainRevision };
  if (a.action === "get") {
    if (!a.part || a.part === "summary")
      return ctx.results.bounded(
        {
          ...meta,
          config: {
            tileSize: data.tileSize,
            blockCount: data.blockCount,
            weightMapSize: data.weightMapSize,
            lightMapSize: data.lightMapSize,
          },
          sourceTileSize: data.sourceTileSize,
          ...d,
          size: [data.blockCount[0] * 32 * data.tileSize, data.blockCount[1] * 32 * data.tileSize],
          layerCount: data.layers.length,
        },
        a,
      );
    if (a.part === "layers") return ctx.results.page(data.layers, a, meta);
    if (a.part === "blocks")
      return ctx.results.page(
        Array.from({ length: data.blocks.length / 4 }, (_, i) => ({
          x: i % data.blockCount[0],
          y: Math.floor(i / data.blockCount[0]),
          layers: data.blocks.slice(i * 4, i * 4 + 4),
        })),
        a,
        meta,
      );
    const weights = a.part === "weights",
      width = weights ? d.weightWidth : d.width,
      rows = weights ? d.weightHeight : d.height,
      r = region(a.region, width, rows);
    check(r.width * r.height <= 65536, "INPUT_TOO_LARGE", "Read at most 65536 samples per region");
    const items = [];
    for (let y = r.y; y < r.y + r.height; y++)
      for (let x = r.x; x < r.x + r.width; x++)
        items.push(
          weights
            ? {
                x,
                y,
                weights: Array.from(
                  data.weights.subarray((y * width + x) * 4, (y * width + x) * 4 + 4),
                ),
              }
            : { x, y, height: (data.heights[y * width + x] - 32768) / 128 },
        );
    return ctx.results.page(items, a, { ...meta, region: r });
  }
  check(
    a.action === "edit" && a.changes?.length,
    "MISSING_ARGUMENT",
    "Terrain edit requires changes",
  );
  check(
    a.expectedTerrainRevision === terrainRevision,
    "TERRAIN_REVISION_CONFLICT",
    "Read terrain again before editing",
    { terrainRevision },
  );
  // Reject live unsaved terrain sculpting rather than silently overwrite editor-owned buffers.
  await ctx.script("terrainWriteGuard", info.uuid);
  const canonicalBefore = encode(data);
  for (const c of a.changes) data = change(data, c);
  await textures(ctx, data.layers);
  const bytes = encode(data);
  if (bytes.equals(canonicalBefore)) return { ...meta, modified: 0, noOp: true };
  await ctx.script("terrainWriteGuard", info.uuid);
  check(
    fs.readFileSync(file).equals(before),
    "TERRAIN_REVISION_CONFLICT",
    "Terrain changed while preparing edit",
  );
  replace(file, bytes);
  try {
    await ctx.db("reimport-asset", info.url);
    await ctx.waitAssets();
    check(
      fs.readFileSync(file).equals(bytes),
      "ASSET_WRITE_REJECTED",
      "Terrain source changed during import",
    );
    await verifyImportedTerrain(ctx, info.uuid, data);
  } catch (e) {
    const error = caught(e);
    if (
      error.code === "EDITOR_REQUEST_TIMEOUT" ||
      error.code === "TIMEOUT" ||
      error.code === "EDITOR_RECOVERY_REQUIRED"
    ) {
      error.details = { ...error.details, asset: info.uuid, outcomeUnknown: true };
      throw error;
    }
    if (fs.readFileSync(file).equals(bytes)) {
      replace(file, before);
      try {
        await ctx.db("reimport-asset", info.url);
        await ctx.waitAssets();
        error.details = { ...error.details, rolledBack: fs.readFileSync(file).equals(before) };
      } catch (rollback) {
        error.details = { ...error.details, rollbackError: caught(rollback).message };
      }
    }
    throw error;
  }
  ctx.persistence?.saved.add(info.uuid);
  return {
    ...meta,
    terrainRevision: hash(bytes.toString("base64")),
    modified: 1,
    verified: true,
    config: configOf(data),
    verificationScope: "imported-config-and-buffer-sizes",
    undoable: false,
  };
}
function configOf(data: TerrainData) {
  return {
    tileSize: data.tileSize,
    blockCount: data.blockCount,
    weightMapSize: data.weightMapSize,
    lightMapSize: data.lightMapSize,
  };
}
export async function verifyImportedTerrain(
  ctx: Pick<AnimationContext, "script">,
  uuid: string,
  data: TerrainData,
) {
  const actual = await ctx.script("importedTerrainInfo", uuid),
    expected = {
      config: configOf(data),
      heightCount: data.heights.length,
      normalCount: data.normals.length,
      weightCount: data.weights.length,
      blockLayerCount: data.blocks.length,
    };
  check(
    isDeepStrictEqual(actual, expected),
    "TERRAIN_IMPORT_MISMATCH",
    "Imported terrain differs from the prepared data",
    { asset: uuid, expected, actual },
  );
  return actual;
}
async function textures(ctx: AnimationContext, layers: { detailMap: string; normalMap: string }[]) {
  for (const id of new Set(layers.flatMap((l) => [l.detailMap, l.normalMap]).filter(Boolean))) {
    const info = await ctx.asset(id);
    check(
      info.uuid === id,
      "INVALID_ARGUMENT",
      "Terrain texture references require UUIDs, not URLs",
      { id },
    );
    check(
      info.type === "cc.Texture2D" || info.extends?.includes("cc.Texture2D"),
      "TYPE_MISMATCH",
      "Terrain textures must be Texture2D UUIDs",
      { uuid: id },
    );
  }
}
function replace(file: string, bytes: Buffer) {
  const temporary = file + "." + randomUUID() + ".build-tmp";
  try {
    fs.writeFileSync(temporary, bytes, { flag: "wx" });
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
