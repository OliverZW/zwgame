import * as cc from "cc";
import { assert, check, fail, finite, record, safeParts, text } from "../../shared/errors";
import type { Data } from "../../shared/types";
import type {
  AnimationDocument,
  AnimationPayload,
  ClipConfig,
  EventSpec,
  KeySpec,
  PathSegment,
  PreparedAnimation,
  TrackSpec,
} from "./requests";
type Curve = cc.RealCurve | cc.QuatCurve | cc.ObjectCurve<unknown>;
const KEY_TIME_EPSILON = 1e-6;
function orderedKeys<T>(curve: { keyframes(): Iterable<[number, T]> }): Array<[number, T]> {
  const pairs = Array.from(curve.keyframes()).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < pairs.length; i++) {
    check(
      pairs[i][0] - pairs[i - 1][0] > KEY_TIME_EPSILON,
      "DUPLICATE_KEYFRAME",
      "Curve contains indistinguishable key times",
      { time: pairs[i][0] },
    );
  }
  return pairs;
}
function upsertSorted<T>(
  curve: {
    keyframes(): Iterable<[number, T]>;
    assignSorted(times: readonly number[], values: T[]): void;
  },
  time: number,
  value: T,
) {
  const pairs = Array.from(curve.keyframes()).filter(
    ([t]) => Math.abs(t - time) > KEY_TIME_EPSILON,
  );
  pairs.push([time, value]);
  pairs.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < pairs.length; i++)
    check(
      pairs[i][0] - pairs[i - 1][0] > KEY_TIME_EPSILON,
      "DUPLICATE_KEYFRAME",
      "Curve contains indistinguishable key times",
      { time: pairs[i][0] },
    );
  // Creator 3.8.8 addKeyFrame inserts middle keys at iNext - 1. Reassign through
  // the public sorted API instead; preserve untouched key values and tangents.
  curve.assignSorted(
    pairs.map(([t]) => t),
    pairs.map(([, v]) => v),
  );
}
export function normalizeCurve(curve: Curve) {
  if (curve instanceof cc.RealCurve) curve.assignSorted(orderedKeys(curve));
  else if (curve instanceof cc.QuatCurve) curve.assignSorted(orderedKeys(curve));
  else curve.assignSorted(orderedKeys(curve));
}
function index(value: number, length: number, label: string): number {
  check(
    Number.isInteger(value) && value >= 0 && value < length,
    "OUT_OF_RANGE",
    label + " index out of range",
    { value, length },
  );
  return value;
}
function curveAt(track: cc.animation.Track, channel: number): Curve {
  const list = Array.from(track.channels()),
    count = track instanceof cc.animation.VectorTrack ? track.componentsCount : list.length,
    entry = list[index(channel, count, "channel")];
  const curve: unknown = entry.curve;
  check(
    curve instanceof cc.RealCurve ||
      curve instanceof cc.QuatCurve ||
      curve instanceof cc.ObjectCurve,
    "UNSUPPORTED_ANIMATION_CURVE",
    "Unsupported curve",
  );
  return curve;
}
function kind(track: cc.animation.Track): string {
  if (track.proxy) {
    return "unsupported-proxy";
  }
  if (track instanceof cc.animation.RealTrack) {
    return "real";
  }
  if (track instanceof cc.animation.VectorTrack) {
    return "vector";
  }
  if (track instanceof cc.animation.QuatTrack) {
    return "quat";
  }
  if (track instanceof cc.animation.ColorTrack) {
    return "color";
  }
  if (track instanceof cc.animation.SizeTrack) {
    return "size";
  }
  if (track instanceof cc.animation.ObjectTrack) {
    return "object";
  }
  return cc.js.getClassName(track);
}
function pathRead(path: Readonly<cc.animation.TrackPath>): PathSegment[] {
  const out: PathSegment[] = [];
  for (let i = 0; i < path.length; i++) {
    if (path.isHierarchyAt(i)) {
      out.push({ kind: "hierarchy", value: path.parseHierarchyAt(i) });
    } else if (path.isComponentAt(i)) {
      out.push({ kind: "component", value: path.parseComponentAt(i) });
    } else if (path.isPropertyAt(i)) {
      out.push({ kind: "property", value: path.parsePropertyAt(i) });
    } else if (path.isElementAt(i)) {
      out.push({ kind: "element", value: path.parseElementAt(i) });
    } else {
      fail("UNSUPPORTED_ANIMATION_PATH", "Custom path resolver cannot be edited");
    }
  }
  return out;
}
function pathMake(segments: PathSegment[]): cc.animation.TrackPath {
  check(segments.length, "INVALID_ANIMATION_PATH", "Track path must not be empty");
  const path = new cc.animation.TrackPath();
  for (const segment of segments) {
    if (segment.kind === "hierarchy") {
      check(
        !segment.value.split("/").some((s) => s === ".." || s === "."),
        "INVALID_ANIMATION_PATH",
        "Hierarchy path must be relative",
      );
      path.toHierarchy(segment.value);
    } else if (segment.kind === "component") {
      const type = cc.js.getClassByName(text(segment.value));
      check(type, "UNKNOWN_COMPONENT", "Animation component class is not registered", {
        type: segment.value,
      });
      path.toComponent(segment.value);
    } else if (segment.kind === "property") {
      safeParts(text(segment.value));
      path.toProperty(segment.value);
    } else {
      check(
        Number.isInteger(segment.value) && segment.value >= 0,
        "OUT_OF_RANGE",
        "Array element must be nonnegative",
      );
      path.toElement(segment.value);
    }
  }
  return path;
}
function config(clip: cc.AnimationClip, input: ClipConfig): void {
  if (input.name !== undefined) {
    clip.name = text(input.name, "name");
  }
  if (input.duration !== undefined) {
    check(finite(input.duration) >= 0, "OUT_OF_RANGE", "Duration must be nonnegative");
    clip.duration = input.duration;
  }
  if (input.sample !== undefined) {
    check(finite(input.sample) > 0, "OUT_OF_RANGE", "Sample must be positive");
    clip.sample = input.sample;
  }
  if (input.speed !== undefined) {
    check(finite(input.speed) > 0, "OUT_OF_RANGE", "Speed must be positive");
    clip.speed = input.speed;
  }
  if (input.wrapMode !== undefined) {
    const mode =
      cc.AnimationClip.WrapMode[input.wrapMode as keyof typeof cc.AnimationClip.WrapMode];
    check(typeof mode === "number", "INVALID_ENUM", "Unsupported wrap mode");
    clip.wrapMode = mode;
  }
}
function time(t: number, duration: number): void {
  check(
    Number.isFinite(t) && t >= 0 && t <= duration,
    "OUT_OF_RANGE",
    "Key/event time must be within clip duration",
    { time: t, duration },
  );
}
function pack(value: unknown): unknown {
  if (value instanceof cc.Asset) {
    return { uuid: value._uuid, type: cc.js.getClassName(value) };
  }
  if (value instanceof cc.Quat) {
    return { x: value.x, y: value.y, z: value.z, w: value.w };
  }
  return value;
}
function keys(curve: Curve): Array<
  KeySpec & {
    index: number;
  }
> {
  const out: Array<
    KeySpec & {
      index: number;
    }
  > = [];
  for (let i = 0; i < curve.keyFramesCount; i++) {
    if (curve instanceof cc.RealCurve) {
      const v = curve.getKeyframeValue(i);
      out.push({
        index: i,
        time: curve.getKeyframeTime(i),
        value: v.value,
        interpolation:
          v.interpolationMode === cc.RealInterpolationMode.CONSTANT
            ? "constant"
            : v.interpolationMode === cc.RealInterpolationMode.CUBIC
              ? "cubic"
              : "linear",
        leftTangent: v.leftTangent,
        rightTangent: v.rightTangent,
        leftTangentWeight: v.leftTangentWeight,
        rightTangentWeight: v.rightTangentWeight,
        tangentWeightMode: v.tangentWeightMode,
      });
    } else if (curve instanceof cc.QuatCurve) {
      const v = curve.getKeyframeValue(i);
      out.push({
        index: i,
        time: curve.getKeyframeTime(i),
        value: pack(v.value),
        interpolation:
          v.interpolationMode === cc.QuatInterpolationMode.CONSTANT ? "constant" : "slerp",
      });
    } else {
      out.push({
        index: i,
        time: curve.getKeyframeTime(i),
        value: pack(curve.getKeyframeValue(i)),
        interpolation: "constant",
      });
    }
  }
  return out;
}
async function objectValue(value: unknown, track: cc.animation.Track): Promise<unknown> {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return finite(value);
  }
  const ref = record(value),
    uuid = text(ref.uuid, "object key asset uuid");
  check(
    ref.type === undefined || typeof ref.type === "string",
    "TYPE_MISMATCH",
    "Object key type must be a string",
  );
  const asset = await new Promise<cc.Asset>((resolve, reject) =>
    cc.assetManager.loadAny({ uuid }, (err: Error | null, result: cc.Asset) =>
      err ? reject(err) : resolve(result),
    ),
  );
  const expected =
    typeof ref.type === "string"
      ? ref.type
      : pathRead(track.path).some((p) => p.kind === "property" && p.value === "spriteFrame")
        ? "cc.SpriteFrame"
        : undefined;
  if (expected) {
    check(
      cc.js.getClassName(asset) === expected ||
        cc.js.isChildClassOf(
          asset.constructor,
          assert(cc.js.getClassByName(expected), "UNKNOWN_TYPE", "Unknown object key type"),
        ),
      "TYPE_MISMATCH",
      "Object key asset type mismatch",
      { expected, actual: cc.js.getClassName(asset) },
    );
  }
  return asset;
}
export async function put(
  curve: Curve,
  key: KeySpec,
  track: cc.animation.Track,
  duration: number,
): Promise<void> {
  if (!(curve instanceof cc.RealCurve)) {
    check(
      [
        key.leftTangent,
        key.rightTangent,
        key.leftTangentWeight,
        key.rightTangentWeight,
        key.tangentWeightMode,
      ].every((v) => v === undefined),
      "INVALID_INTERPOLATION",
      "Tangents apply only to real curves",
    );
  }
  time(key.time, duration);
  if (curve instanceof cc.RealCurve) {
    const value = finite(key.value);
    const v: Partial<cc.RealKeyframeValue> = { value };
    if (track instanceof cc.animation.ColorTrack) {
      check(value >= 0 && value <= 255, "OUT_OF_RANGE", "Color channel must be 0..255");
    }
    check(
      !key.interpolation || ["constant", "linear", "cubic"].includes(key.interpolation),
      "INVALID_INTERPOLATION",
      "Real curve supports constant/linear/cubic",
    );
    v.interpolationMode =
      key.interpolation === "constant"
        ? cc.RealInterpolationMode.CONSTANT
        : key.interpolation === "cubic"
          ? cc.RealInterpolationMode.CUBIC
          : cc.RealInterpolationMode.LINEAR;
    for (const k of [
      "leftTangent",
      "rightTangent",
      "leftTangentWeight",
      "rightTangentWeight",
    ] as const) {
      if (key[k] !== undefined) {
        v[k] = finite(key[k]);
      }
    }
    if (key.tangentWeightMode !== undefined) {
      check(
        Number.isInteger(key.tangentWeightMode) &&
          key.tangentWeightMode >= 0 &&
          key.tangentWeightMode <= 3,
        "INVALID_ENUM",
        "Invalid tangent weight mode",
      );
      v.tangentWeightMode = key.tangentWeightMode;
    }
    upsertSorted(curve, key.time, v);
  } else if (curve instanceof cc.QuatCurve) {
    check(
      !key.interpolation || ["constant", "slerp"].includes(key.interpolation),
      "INVALID_INTERPOLATION",
      "Quaternion curve supports constant/slerp",
    );
    const obj = record(key.value),
      x = finite(obj.x),
      y = finite(obj.y),
      z = finite(obj.z),
      w = finite(obj.w);
    check(
      Math.abs(x * x + y * y + z * z + w * w - 1) < 1e-4,
      "INVALID_QUATERNION",
      "Quaternion must be normalized",
    );
    upsertSorted(curve, key.time, {
      value: new cc.Quat(x, y, z, w),
      interpolationMode:
        key.interpolation === "constant"
          ? cc.QuatInterpolationMode.CONSTANT
          : cc.QuatInterpolationMode.SLERP,
    });
  } else {
    check(
      !key.interpolation || key.interpolation === "constant",
      "INVALID_INTERPOLATION",
      "Object curve supports constant interpolation",
    );
    upsertSorted(curve, key.time, await objectValue(key.value, track));
  }
}
async function makeTrack(spec: TrackSpec, duration: number): Promise<cc.animation.Track> {
  let track: cc.animation.Track;
  switch (spec.kind) {
    case "real":
      track = new cc.animation.RealTrack();
      break;
    case "vector": {
      const v = new cc.animation.VectorTrack();
      v.componentsCount = spec.componentsCount ?? 3;
      check(
        v.componentsCount >= 2 && v.componentsCount <= 4,
        "OUT_OF_RANGE",
        "Vector dimension must be 2..4",
      );
      track = v;
      break;
    }
    case "quat":
      track = new cc.animation.QuatTrack();
      break;
    case "color":
      track = new cc.animation.ColorTrack();
      break;
    case "size":
      track = new cc.animation.SizeTrack();
      break;
    case "object":
      track = new cc.animation.ObjectTrack<unknown>();
      break;
    default:
      fail("UNSUPPORTED_ANIMATION_TRACK", "Unsupported track kind");
  }
  track.path = pathMake(spec.path);
  const channels = new Set<number>();
  for (const channel of spec.channels || []) {
    check(!channels.has(channel.index), "DUPLICATE_CHANNEL", "Channel specified twice");
    channels.add(channel.index);
    const curve = curveAt(track, channel.index),
      times = new Set<number>();
    let previousTime: number | undefined;
    for (const key of [...channel.keys].sort((a, b) => a.time - b.time)) {
      time(key.time, duration);
      check(
        !times.has(key.time) &&
          (previousTime === undefined || key.time - previousTime > KEY_TIME_EPSILON),
        "DUPLICATE_KEYFRAME",
        "Duplicate channel time",
      );
      times.add(key.time);
      previousTime = key.time;
      await put(curve, key, track, duration);
    }
  }
  return track;
}
function event(spec: EventSpec, duration: number): cc.AnimationClip.IEvent {
  time(spec.time, duration);
  check(
    /^[$_\p{ID_Start}][$_\u200C\u200D\p{ID_Continue}]*$/u.test(spec.func),
    "INVALID_EVENT",
    "Event must name a component method",
  );
  check(
    Array.isArray(spec.params) && spec.params.every((p) => typeof p === "string"),
    "TYPE_MISMATCH",
    "Creator event params must be strings",
  );
  return { frame: spec.time, func: spec.func, params: [...spec.params] };
}
function describe(clip: cc.AnimationClip): AnimationDocument {
  return {
    clip: {
      name: clip.name,
      duration: clip.duration,
      sample: clip.sample,
      speed: clip.speed,
      wrapMode: String(cc.AnimationClip.WrapMode[clip.wrapMode]),
    },
    tracks: Array.from(clip.tracks).map((track, index) => {
      const k = kind(track);
      let path: PathSegment[] = [];
      try {
        path = pathRead(track.path);
      } catch {
        return { index, kind: k, path, supported: false, channels: [] };
      }
      const supported = ["real", "vector", "quat", "color", "size", "object"].includes(k);
      return {
        index,
        kind: k,
        path,
        supported,
        ...(track instanceof cc.animation.VectorTrack
          ? { componentsCount: track.componentsCount }
          : {}),
        channels: supported
          ? Array.from(track.channels())
              .slice(
                0,
                track instanceof cc.animation.VectorTrack ? track.componentsCount : undefined,
              )
              .map((_, i) => ({ index: i, keys: keys(curveAt(track, i)) }))
          : [],
      };
    }),
    events: clip.events.map((e, index) => ({
      index,
      time: e.frame,
      func: e.func,
      params: [...e.params],
    })),
  };
}
export async function prepareAnimation(payload: AnimationPayload): Promise<PreparedAnimation> {
  let clip: cc.AnimationClip;
  if (payload.serialized) {
    const json: unknown = JSON.parse(payload.serialized);
    check(
      Array.isArray(json),
      "UNSUPPORTED_SERIALIZATION",
      "Expected Creator animation object table",
    );
    if (payload.action === "edit") {
      for (const item of json as unknown[]) {
        const row = record(item);
        if (row.__type__ === "cc.AnimationClip") {
          check(
            !row._legacyData &&
              (!Array.isArray(row._curves) || !row._curves.length) &&
              (!Array.isArray(row._keys) || !row._keys.length),
            "LEGACY_ANIMATION_READ_ONLY",
            "Legacy animation conversion is not supported",
          );
        }
      }
    }
    const loaded = await new Promise<cc.Asset>((resolve, reject) =>
      cc.assetManager.loadWithJson(
        json as unknown as Data,
        { assetId: "cocos-mcp-animation-" + Date.now() + "-" + Math.random(), cacheAsset: false },
        (err, value) => (err ? reject(err) : resolve(value)),
      ),
    );
    check(loaded instanceof cc.AnimationClip, "TYPE_MISMATCH", "Expected AnimationClip");
    clip = loaded;
  } else {
    check(payload.action === "create", "MISSING_ARGUMENT", "Animation source required");
    clip = new cc.AnimationClip();
    clip.name = "Animation";
    clip.duration = 1;
    clip.sample = 60;
    clip.speed = 1;
    clip.wrapMode = cc.AnimationClip.WrapMode.Normal;
  }
  try {
    if (payload.clip) {
      config(clip, payload.clip);
    }
    for (const change of payload.changes || []) {
      if (change.op === "configure") {
        config(clip, change.clip);
        continue;
      }
      if (change.op === "add_track") {
        clip.addTrack(await makeTrack(change.track, clip.duration));
        continue;
      }
      if (change.op === "add_event") {
        clip.events = [...clip.events, event(change.event, clip.duration)];
        continue;
      }
      if (change.op === "set_event" || change.op === "remove_event") {
        const events = [...clip.events],
          i = index(change.index, events.length, "event");
        if (change.op === "set_event") {
          events[i] = event(change.event, clip.duration);
        } else {
          events.splice(i, 1);
        }
        clip.events = events;
        continue;
      }
      const tracks = Array.from(clip.tracks),
        i = index(change.index, tracks.length, "track"),
        track = tracks[i];
      check(
        ["real", "vector", "quat", "color", "size", "object"].includes(kind(track)),
        "UNSUPPORTED_ANIMATION_TRACK",
        "Cannot edit this track",
      );
      pathRead(track.path);
      if (change.op === "remove_track") {
        clip.removeTrack(i);
      } else if (change.op === "set_track") {
        tracks[i] = await makeTrack(change.track, clip.duration);
        clip.clearTracks();
        for (const t of tracks) {
          clip.addTrack(t);
        }
      } else {
        const curve = curveAt(track, change.channel);
        if (change.op === "upsert_key") {
          await put(curve, change.key, track, clip.duration);
        } else {
          curve.removeKeyframe(index(change.keyIndex, curve.keyFramesCount, "keyframe"));
        }
      }
    }
    for (const track of clip.tracks) {
      for (const channel of track.channels()) {
        const curve = channel.curve as unknown;
        if (
          curve instanceof cc.RealCurve ||
          curve instanceof cc.QuatCurve ||
          curve instanceof cc.ObjectCurve
        ) {
          if (
            payload.action !== "get" &&
            ["real", "vector", "quat", "color", "size", "object"].includes(kind(track))
          ) {
            normalizeCurve(curve);
          }
          for (const t of curve.times()) {
            time(t, clip.duration);
          }
        }
      }
    }
    for (const e of clip.events) {
      time(e.frame, clip.duration);
    }
    clip.events = [...clip.events].sort((a, b) => a.frame - b.frame);
    for (const track of clip.tracks) {
      const range = track.range();
      check(
        !Number.isFinite(range.max) || range.max <= clip.duration,
        "OUT_OF_RANGE",
        "Track range exceeds clip duration",
      );
    }
    const document = describe(clip);
    check(
      typeof EditorExtends.serialize === "function",
      "UNSUPPORTED_CAPABILITY",
      "Creator serializer unavailable",
    );
    const serialized = EditorExtends.serialize(clip);
    return {
      serialized: typeof serialized === "string" ? serialized : JSON.stringify(serialized),
      document,
    };
  } finally {
    if (payload.serialized) {
      cc.assetManager.releaseAsset(clip);
    } else {
      clip.destroy();
    }
  }
}
