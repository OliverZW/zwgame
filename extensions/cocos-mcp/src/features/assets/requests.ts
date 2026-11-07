import type { RequestEnvelope } from "../../shared/types";
export interface AssetArgs extends RequestEnvelope {
  asset?: string;
  url?: string;
  kind?: string;
  content?: string;
  effect?: string;
  technique?: number;
  force?: boolean;
  pattern?: string;
  type?: string;
  mode?: string;
  paths?: string[];
  includeSchema?: boolean;
  edits?: Array<{
    path: string;
    value: unknown;
  }>;
}
