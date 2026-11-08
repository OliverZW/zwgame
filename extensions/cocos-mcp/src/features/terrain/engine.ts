import * as cc from "cc";
import { walk, root } from "../../scene/tree";
import { check } from "../../shared/errors";
import type { ImportedTerrainInfo } from "./requests";
export async function importedTerrainInfo(uuid: string): Promise<ImportedTerrainInfo> {
  const asset = await new Promise<cc.TerrainAsset>((resolve, reject) => {
    cc.assetManager.loadAny(uuid, { reloadAsset: true }, (error: Error | null, value: unknown) => {
      if (error) return reject(error);
      if (!(value instanceof cc.TerrainAsset))
        return reject(new Error("TYPE_MISMATCH: Expected imported TerrainAsset"));
      resolve(value);
    });
  });
  return {
    config: {
      tileSize: asset.tileSize,
      blockCount: [asset.blockCount[0], asset.blockCount[1]],
      weightMapSize: asset.weightMapSize,
      lightMapSize: asset.lightMapSize,
    },
    heightCount: asset.heights.length,
    normalCount: asset.normals.length,
    weightCount: asset.weights.length,
    blockLayerCount: asset.layerBuffer.length,
  };
}
// Terrain inspector keeps mutable buffers outside regular scene property dumps.
// Require unloading referencing nodes before replacing source data to avoid losing native edits.
export function terrainWriteGuard(asset: string) {
  const nodes: string[] = [];
  if (root())
    walk(root(), (node) => {
      if (node.getComponents(cc.Terrain).some((t) => t._asset?._uuid === asset))
        nodes.push(node.uuid);
    });
  check(
    !nodes.length,
    "TERRAIN_ACTIVE_IN_SCENE",
    "Close the referencing scene/prefab before editing terrain source",
    { asset, nodes },
  );
  return { safe: true };
}
