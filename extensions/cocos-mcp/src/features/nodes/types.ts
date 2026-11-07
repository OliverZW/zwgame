import type { Data } from "../../shared/types";
import type { NodeArgs } from "./requests";
export interface PropertyEdit {
  uuid: string;
  path: string;
  value?: unknown;
  reset?: boolean;
  node?: string;
}
export interface NodeTree {
  id?: string;
  name?: string;
  parent?: string;
  prefab?: string;
  active?: boolean;
  properties?: Data;
  components?: ComponentEdit[];
  children?: NodeTree[];
}
export interface ComponentEdit {
  action?: string;
  uuid?: string;
  node?: string;
  type?: string;
  id?: string;
  properties?: Data;
}
export interface NodeEdit {
  action?: string;
  uuid?: string;
  uuids?: string[];
  parent?: string;
  name?: string;
  active?: boolean;
  layer?: number;
  index?: number;
  keepWorldTransform?: boolean;
  tree?: NodeTree;
  file?: string;
}
export interface Operation {
  tool: string;
  args: NodeArgs;
  id?: string;
}
export interface NodeRow {
  uuid: string;
  name: string;
  parent: string | null;
  active: boolean;
  childCount: number;
  depth: number;
  path: string;
  layer: number;
  components: {
    uuid: string;
    type: string;
  }[];
  prefab: string | null;
  deleted?: boolean;
}
export interface Dump extends Data {
  type?: string;
  value: unknown;
  readonly?: boolean;
  isArray?: boolean;
  elementTypeData?: Dump;
  enumList?: {
    value: unknown;
  }[];
  min?: number;
  max?: number;
  name?: string;
}
export interface NodeDump extends Data {
  __comps__: Array<
    Dump & {
      value: Data;
    }
  >;
}
