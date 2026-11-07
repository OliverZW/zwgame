import type { Data } from "../shared/types";
export interface PersistenceChanges {
  saved: Set<string>;
  deleted: Set<string>;
  deletedFiles: string[];
}
export interface EditMetrics {
  targets: Set<string>;
  propertyEdits: number;
}
export class ContextState {
  persistence: PersistenceChanges | null = null;
  batchMetrics: EditMetrics | undefined;
  lastFocusRequest: Data | null = null;
}
