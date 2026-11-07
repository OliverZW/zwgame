import type { RequestEnvelope } from "../shared/types";
export interface EditorArgs extends RequestEnvelope {
  topic?: string;
  search?: string;
}
