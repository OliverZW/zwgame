import type { AssetInfo } from "../features/assets/types";
import type { MaterialDump } from "../features/materials/types";
import type { NodeDump, NodeRow } from "../features/nodes/types";
import type { Locator, OverrideInfo } from "../features/prefabs/types";
import type { CaptureFrame } from "../features/preview/types";
import type { Data } from "../shared/types";
export interface EditorApi {
  Project: {
    path: string;
  };
  App: {
    version: string;
  };
  Message: {
    request(channel: string, message: string, ...args: unknown[]): Promise<unknown>;
    addBroadcastListener?(event: string, fn: (...args: unknown[]) => void): void;
    removeBroadcastListener?(event: string, fn: (...args: unknown[]) => void): void;
  };
  Selection: {
    select(type: string, ids: string[]): void;
    getSelected(type: string): string[];
  };
  Panel: {
    open(name: string): unknown;
  };
  Clipboard: {
    write(type: string, text: string): void;
  };
}
export interface SceneReplies {
  "query-is-ready": boolean;
  "query-current-scene": string | null;
  "query-scene-mode": string;
  "query-dirty": boolean;
  "query-scene-json": unknown;
  "query-node": NodeDump;
  "query-components": Array<{
    name: string;
    cid: string;
    path: string;
  }>;
  "save-scene": string | boolean | undefined;
  "open-scene": boolean;
  "soft-reload": boolean;
  "begin-recording": string;
  "end-recording": unknown;
  "create-node":
    | string
    | {
        uuid: string;
      }
    | Array<
        | string
        | {
            uuid: string;
          }
      >;
  "duplicate-node": string[];
  "set-parent": string[];
  "query-material": MaterialDump;
  "query-effect": MaterialDump["data"];
  "apply-material": boolean;
  "query-nodes-by-asset-uuid": string[];
}
export interface DbReplies {
  "is-busy": boolean;
  "query-asset-info": AssetInfo | null;
  "query-path": string;
  "query-uuid": string;
  "query-asset-data": unknown;
  "query-asset-meta": unknown;
  "query-assets": AssetInfo[];
  "query-asset-users": string[];
  "query-asset-dependencies": string[];
  "create-asset": AssetInfo;
  "copy-asset": unknown;
  "save-asset": unknown;
  "save-asset-meta": unknown;
  "reimport-asset": unknown;
  "refresh-asset": unknown;
  "delete-asset": unknown;
}
export interface ScriptReplies {
  editingContent: unknown;
  importedTerrainInfo: import("../features/terrain/requests").ImportedTerrainInfo;
  terrainWriteGuard: { safe: boolean };
  saveEditingTarget: { saved: boolean };
  prepareAnimation: import("../features/animations/requests").PreparedAnimation;
  flatten: NodeRow[];
  locate: {
    node: string;
    componentIndex: number;
  };
  info: {
    capabilities: Data;
  };
  historyCheckpoint: string;
  finishHistoryCheckpoint: void;
  mergeHistoryCheckpoint: {
    mergedCommands: number;
    undoUnit?: string;
  };
  synchronizationState: {
    recording: boolean;
    manualRecordings: number;
    autoRecordings: number;
  };
  overrides: OverrideInfo;
  describeTargets: Locator[];
  resolveLocator: string;
  viewState: Data;
  capture: CaptureFrame;
  createMaterial: string;
  createScene: unknown;
  reorder: number;
  revertPrefab: unknown;
}
