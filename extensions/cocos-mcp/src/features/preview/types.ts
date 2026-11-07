import type { Data } from "../../shared/types";
export interface RuntimeCheck {
  node: string;
  component?: string;
  componentIndex?: number;
  path?: string;
  exists?: boolean;
  equals?: unknown;
}
export interface CaptureFrame {
  width: number;
  height: number;
  rgba: string;
  flipY: boolean;
  mode: string;
  diagnostics: Data;
}
