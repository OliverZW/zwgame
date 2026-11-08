import { check } from "../../shared/errors";
import type { NodeRow, NodeTree } from "../nodes/types";
export function prefabTerrainGuard(rows: NodeRow[]) {
  const nodes = rows
    .filter((n) => n.components.some((c) => c.type === "cc.Terrain"))
    .map((n) => n.uuid);
  check(
    !nodes.length,
    "UNSUPPORTED_TERRAIN_PREFAB",
    "Creator 3.8.8 cannot create a Prefab containing Terrain",
    { nodes },
  );
}
export function prefabTreeTerrainGuard(tree: NodeTree | undefined) {
  if (!tree) return;
  check(
    !tree.components?.some((c) => c.type === "cc.Terrain"),
    "UNSUPPORTED_TERRAIN_PREFAB",
    "Creator 3.8.8 cannot create a Prefab containing Terrain",
    { nodeName: tree.name || "" },
  );
  for (const child of tree.children || []) prefabTreeTerrainGuard(child);
}
