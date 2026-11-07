import type { RequestEnvelope } from "../../shared/types";
import type { ComponentEdit, NodeEdit, NodeTree, Operation, PropertyEdit } from "./types";
export interface NodeArgs extends RequestEnvelope {
  uuid?: string;
  uuids?: string[];
  node?: string;
  parent?: string;
  root?: string;
  name?: string;
  type?: string;
  path?: string;
  paths?: string[];
  component?: string;
  includeSchema?: boolean;
  depth?: number;
  sinceRevision?: string;
  tree?: NodeTree;
  file?: string;
  operations?: Operation[];
  edits?: Array<NodeEdit & Partial<PropertyEdit> & Partial<ComponentEdit>>;
  index?: number;
  active?: boolean;
  layer?: number;
  keepWorldTransform?: boolean;
}
