import type { RequestEnvelope } from "../../shared/types";
import type { RuntimeCheck } from "./types";
export interface PreviewArgs extends RequestEnvelope {
  asset?: string;
  node?: string;
  component?: string;
  componentIndex?: number;
  path?: string;
  checks?: RuntimeCheck[];
  input?: {
    type: string;
    x?: number;
    y?: number;
    key?: string;
    text?: string;
  };
  mode?: string;
  dirtyPolicy?: string;
  file?: string;
  includeDiagnostics?: boolean;
  width?: number;
  height?: number;
  image?: boolean;
  imageSize?: number;
  transparent?: boolean;
  background?: number[];
  camera?: {
    position?: {
      x: number;
      y: number;
      z: number;
    };
    rotation?: {
      x: number;
      y: number;
      z: number;
    };
    orthoHeight?: number;
    fov?: number;
  };
  _framing?: unknown;
}
