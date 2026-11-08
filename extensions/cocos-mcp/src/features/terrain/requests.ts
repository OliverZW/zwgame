import type { RequestEnvelope } from "../../shared/types";
export interface TerrainConfig {
  tileSize: number;
  blockCount: [number, number];
  weightMapSize: number;
  lightMapSize: number;
}
export interface ImportedTerrainInfo {
  config: TerrainConfig;
  heightCount: number;
  normalCount: number;
  weightCount: number;
  blockLayerCount: number;
}
export interface TerrainLayer {
  slot: number;
  detailMap: string;
  normalMap: string;
  tileSize: number;
  roughness: number;
  metallic: number;
}
export interface TerrainRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type TerrainChange =
  | { op: "configure"; config: Partial<TerrainConfig> }
  | { op: "heights"; region: TerrainRegion; values: number[] }
  | {
      op: "sculpt";
      mode: "raise" | "lower" | "flatten" | "smooth";
      x: number;
      y: number;
      radius: number;
      strength: number;
      falloff?: number;
      height?: number;
    }
  | { op: "layer"; layer: TerrainLayer }
  | { op: "remove_layer"; slot: number }
  | { op: "block_layers"; x: number; y: number; layers: number[] }
  | {
      op: "paint";
      x: number;
      y: number;
      radius: number;
      strength: number;
      falloff?: number;
      slot: number;
    };
export interface TerrainArgs extends RequestEnvelope {
  action: "create" | "get" | "edit" | "copy" | "delete" | "bind";
  asset?: string;
  url?: string;
  node?: string;
  config?: Partial<TerrainConfig>;
  changes?: TerrainChange[];
  expectedTerrainRevision?: string;
  part?: "summary" | "heights" | "weights" | "layers" | "blocks";
  region?: TerrainRegion;
  force?: boolean;
}
