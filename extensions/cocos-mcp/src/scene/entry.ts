import { prepareAnimation } from "../features/animations/engine";
import { terrainWriteGuard, importedTerrainInfo } from "../features/terrain/engine";
import { createMaterial } from "../features/materials/engine";
import { reorder } from "../features/nodes/engine";
import {
  describeTargets,
  overrides,
  resolveLocator,
  revertPrefab,
} from "../features/prefabs/engine";
import { capture } from "../features/preview/capture-engine";
import { makeScene } from "../features/scenes/engine";
import { viewState } from "./editor-view";
import {
  finishHistoryCheckpoint,
  historyCheckpoint,
  mergeHistoryCheckpoint,
  synchronizationState,
  saveEditingTarget,
} from "./history";
import { flatten, locate, root, editingContent } from "./tree";
import { sceneMethod } from "../shared/scene-result";
export function load() {}
export function unload() {}
const handlers = {
  editingContent,
  importedTerrainInfo,
  terrainWriteGuard,
  info() {
    return {
      root: root()?.uuid || null,
      nodeCount: flatten().length,
      capabilities: {
        serialize:
          typeof EditorExtends !== "undefined" && typeof EditorExtends.serialize === "function",
        prefabPreview: !!cce.Preview?.prefabPreview,
        prefab: !!cce.Prefab,
      },
    };
  },
  flatten,
  locate,
  createScene: makeScene,
  reorder,
  overrides,
  revertPrefab,
  historyCheckpoint,
  finishHistoryCheckpoint,
  mergeHistoryCheckpoint,
  synchronizationState,
  saveEditingTarget,
  viewState,
  describeTargets,
  resolveLocator,
  createMaterial,
  capture,
  prepareAnimation,
};
export const methods = Object.fromEntries(
  Object.entries(handlers).map(([name, method]) => [
    name,
    sceneMethod(method as (...args: unknown[]) => unknown),
  ]),
);
