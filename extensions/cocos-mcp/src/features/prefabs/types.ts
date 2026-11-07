export interface OverrideInfo {
  prefab: null | {
    asset?: string;
    instance?: {
      propertyOverrides?: unknown[];
    };
  };
  removedComponents: Array<{
    fileID: string;
    fileId?: string;
    node?: string;
  }>;
  mountedRoot?: unknown;
}
export interface Locator {
  asset?: string;
  liveUuid: string;
  fileId: string | null;
  nodeFileId: string | null;
  instanceChain: string[];
  steps: Array<{
    index: number;
    name: string;
  }>;
  type: string;
  componentIndex?: number;
}
