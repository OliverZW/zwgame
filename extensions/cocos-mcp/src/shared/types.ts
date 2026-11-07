export type Data = Record<string, unknown>;
export interface PageArgs {
  cursor?: string;
  limit?: number;
  fields?: string[];
  maxBytes?: number;
  resultHandle?: string;
}
export interface Mutation extends Data {
  uuid?: string;
  url?: string;
  node?: string;
  uuids?: string[];
  modified?: number;
  removed?: number;
  deleted?: string;
  ids?: Record<string, string>;
  objects?: Mutation[];
  saved?: boolean;
  _image?: {
    type: "image";
    data: string;
    mimeType: string;
  };
  diagnostics?: Data;
  width?: number;
  height?: number;
  mode?: string | null;
  noOp?: boolean;
  operationId?: string;
}
export interface ErrorInfo {
  code: string;
  message: string;
  details?: Data;
}
export interface RequestEnvelope extends PageArgs {
  action?: string;
  expectedRevision?: string;
  operationId?: string;
}
