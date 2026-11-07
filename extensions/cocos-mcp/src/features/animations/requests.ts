import type { PageArgs } from "../../shared/types";
export type TrackKind = "real" | "vector" | "quat" | "color" | "size" | "object";
export type PathSegment =
  | {
      kind: "hierarchy";
      value: string;
    }
  | {
      kind: "component";
      value: string;
    }
  | {
      kind: "property";
      value: string;
    }
  | {
      kind: "element";
      value: number;
    };
export interface ClipConfig {
  name?: string;
  duration?: number;
  sample?: number;
  speed?: number;
  wrapMode?: string;
}
export interface KeySpec {
  time: number;
  value: unknown;
  interpolation?: "constant" | "linear" | "cubic" | "slerp";
  leftTangent?: number;
  rightTangent?: number;
  leftTangentWeight?: number;
  rightTangentWeight?: number;
  tangentWeightMode?: number;
}
export interface TrackSpec {
  kind: TrackKind;
  path: PathSegment[];
  componentsCount?: number;
  channels?: Array<{
    index: number;
    keys: KeySpec[];
  }>;
}
export interface EventSpec {
  time: number;
  func: string;
  params: string[];
}
export type AnimationChange =
  | {
      op: "configure";
      clip: ClipConfig;
    }
  | {
      op: "add_track";
      track: TrackSpec;
    }
  | {
      op: "set_track";
      index: number;
      track: TrackSpec;
    }
  | {
      op: "remove_track";
      index: number;
    }
  | {
      op: "upsert_key";
      index: number;
      channel: number;
      key: KeySpec;
    }
  | {
      op: "remove_key";
      index: number;
      channel: number;
      keyIndex: number;
    }
  | {
      op: "add_event";
      event: EventSpec;
    }
  | {
      op: "set_event";
      index: number;
      event: EventSpec;
    }
  | {
      op: "remove_event";
      index: number;
    };
export interface AnimationArgs extends PageArgs {
  action: "create" | "get" | "edit" | "copy" | "delete" | "bind" | "unbind";
  asset?: string;
  url?: string;
  clip?: ClipConfig;
  changes?: AnimationChange[];
  expectedClipRevision?: string;
  expectedRevision?: string;
  node?: string;
  component?: string;
  bindingMode?: "append" | "replace";
  defaultClip?: boolean;
  playOnLoad?: boolean;
  force?: boolean;
  part?: "summary" | "tracks" | "keys" | "events";
  track?: number;
  channel?: number;
}
export interface AnimationDocument {
  clip: Required<ClipConfig>;
  tracks: Array<{
    index: number;
    kind: string;
    path: PathSegment[];
    supported: boolean;
    componentsCount?: number;
    channels: Array<{
      index: number;
      keys: Array<
        KeySpec & {
          index: number;
        }
      >;
    }>;
  }>;
  events: Array<
    EventSpec & {
      index: number;
    }
  >;
}
export interface AnimationPayload {
  action: "get" | "create" | "edit";
  serialized?: string;
  clip?: ClipConfig;
  changes?: AnimationChange[];
}
export interface PreparedAnimation {
  serialized: string;
  document: AnimationDocument;
}
