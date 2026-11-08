import type { Data, ErrorInfo, Mutation, RequestEnvelope } from "../shared/types";
export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Schema & {
    type: "object";
    properties: Record<string, Schema>;
    required: string[];
  };
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    openWorldHint: boolean;
  };
}
export interface Schema {
  type?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: Schema;
  enum?: unknown[];
  allOf?: Schema[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  if?: Schema;
  then?: Schema;
  const?: unknown;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
}
export interface ClientInfo {
  id: string;
  name: string;
  processId?: number;
  version?: string;
  transport?: string;
  lastSeen?: number;
  state?: string;
}
export interface Connection extends Data {
  project: string;
  projectUuid: string;
  instance: string;
  url: string;
  token: string;
}
export type IpcMessage =
  | {
      kind: "call";
      id: string;
      name: string;
      args: RequestEnvelope;
    }
  | {
      kind: "reply";
      id: string;
      value?: Mutation;
      error?: ErrorInfo;
    }
  | {
      kind: "clients";
      clients: ClientInfo[];
    }
  | {
      kind: "ready";
      manifest: Connection;
      runtime?: {
        path: string;
        version?: string;
      };
    };
export interface Catalog extends Data {
  tools: ToolDefinition[];
  instructions: string;
  schemaHash: string;
  extensionVersion: string;
  schemaVersion: number;
}
