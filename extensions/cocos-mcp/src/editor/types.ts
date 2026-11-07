import type { NodeRow } from "../features/nodes/types";
import type { ErrorInfo, Mutation } from "../shared/types";
export interface State {
  ready: boolean;
  asset: string | null;
  mode: string | null;
  dirty: boolean;
  revision: string;
  context: string | null;
  rows: NodeRow[];
  stable: boolean;
  settledAt?: string | null;
  revisionBasis?: string;
  contentHash?: string;
  reason?: string;
}
export interface Snapshot {
  context: string | null;
  rows: NodeRow[];
}
export interface Job {
  status: string;
  started?: string;
  finished?: string;
  requestHash?: string;
  result?: Mutation;
  error?: ErrorInfo;
}
