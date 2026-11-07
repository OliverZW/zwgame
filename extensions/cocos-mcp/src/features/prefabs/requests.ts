import type { RequestEnvelope } from "../../shared/types";
import type { NodeTree, Operation } from "../nodes/types";
export interface PrefabArgs extends RequestEnvelope {
  asset?: string;
  url?: string;
  node?: string;
  parent?: string;
  tree?: NodeTree;
  file?: string;
  operations?: Operation[];
  force?: boolean;
  recursive?: boolean;
  dirtyPolicy?: string;
  restoreTarget?: boolean;
  fileId?: string;
}
