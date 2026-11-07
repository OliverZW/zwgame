import type * as cc from "cc";
import type { PanelStatus } from "../editor/lifecycle";
import type { Data } from "../shared/types";
import type { EditorApi } from "./editor";
export interface UndoCommand extends Data {
  undoData: Map<string, unknown>;
  redoData: Map<string, unknown>;
  uuids: string[];
  applyData: Function;
}
export interface UndoManager {
  _commandArray: UndoCommand[];
  _index: number;
  _lastSavedCommand: UndoCommand | null;
  _manualCommands?: unknown[];
  _autoCommands?: unknown[];
  updateDump?(uuids: string[], notify: boolean): void;
}
export interface HistoryCheckpoint {
  manager: UndoManager;
  commands: UndoCommand[];
  index: number;
  saved: UndoCommand | null;
  manual?: unknown[];
  auto?: unknown[];
  contextRoot?: string;
}
export interface PrefabPreview {
  constructor: new () => PrefabPreview;
  init(name: string, id: string): void;
  setPrefab(uuid: string): Promise<void>;
  is2DView(): boolean;
  viewToggle(): void;
  resetCameraView(): void;
  enableGrid: boolean;
  enableAxis: boolean;
  grid?: {
    node: cc.Node;
  };
  worldAxisNode?: cc.Node;
  cameraComp: cc.Camera;
  scene: cc.Scene;
  _modelNode?: cc.Node;
  previewBuffer: {
    getImageData?: Function;
    data?: unknown;
    device?: {
      gfxAPI: number;
    };
    needInvertGFXApi?: number[];
    clear?(): void;
  };
  queryPreviewData(options: { width: number; height: number }): Promise<unknown>;
  hide?(): void;
  clearPreviewBuffer?(): void;
}
export interface PanelContext {
  $: Record<
    string,
    HTMLElement & {
      value: string;
      disabled: boolean;
    }
  >;
  _polling?: boolean;
  _disposed?: boolean;
  _pending?: boolean;
  _status?: PanelStatus;
  _loadedNode?: boolean;
  _timer?: NodeJS.Timeout;
  refreshStatus(): Promise<void>;
  control(method: string, value?: unknown): Promise<void>;
}
declare global {
  const Editor: EditorApi & {
    Package: {
      disable(path: string): Promise<void>;
      enable(path: string): Promise<void>;
    };
    Panel: EditorApi["Panel"] & {
      define<T>(options: T & ThisType<PanelContext>): T;
    };
  };
  const EditorExtends: {
    serialize(value: unknown): unknown;
  };
  const cce: {
    Scene: {
      rootNode: cc.Node;
    };
    Node: {
      query(uuid: string): cc.Node | null;
      queryDump(uuid: string): {
        removedComponents?: Array<{
          fileID: string;
        }>;
        mountedRoot?: unknown;
      };
      change(uuid: string, node: cc.Node): void;
    };
    Prefab: {
      canModifySibling(uuid: string, index: number, delta: number): boolean;
      revertPrefab(uuid: string): Promise<unknown>;
    };
    Preview?: {
      prefabPreview: PrefabPreview;
    };
    SceneFacadeManager: {
      getCurrentFacade(): {
        _undoMgr: UndoManager;
        querySelection(): string[];
        getCameraProperty(): unknown;
        saveScene(asNew: boolean): Promise<unknown>;
        querySceneDirty(): Promise<boolean>;
        queryCurrentSceneUuid(): string;
      };
    };
  };
}
