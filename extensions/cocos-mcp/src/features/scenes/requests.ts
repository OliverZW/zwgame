import type { RequestEnvelope } from "../../shared/types";
import type { ComponentEdit, NodeEdit, PropertyEdit } from "../nodes/types";
export interface SceneArgs extends RequestEnvelope {
  asset?: string;
  url?: string;
  mode?: string;
  dirtyPolicy?: string;
  edits?: Array<NodeEdit & Partial<PropertyEdit> & Partial<ComponentEdit>>;
  force?: boolean;
}
