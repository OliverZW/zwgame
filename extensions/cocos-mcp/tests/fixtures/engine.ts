// The 3.8.8 public curve API accepts parameter objects; its private keyframe
// constructors are intentionally absent from this test boundary.
export enum RealInterpolationMode {
  LINEAR,
  CONSTANT,
  CUBIC,
}
export enum QuatInterpolationMode {
  SLERP,
  CONSTANT,
}
class Curve {
  values: Array<{ time: number; value: unknown }> = [];
  indexOfKeyframe(time: number) {
    return this.values.findIndex((x) => x.time === time);
  }
  removeKeyframe(index: number) {
    this.values.splice(index, 1);
  }
  addKeyFrame(time: number, value: unknown) {
    const next = this.values.findIndex((k) => k.time > time);
    // Reproduce the 3.8.8 middle-insertion defect at the test boundary.
    if (next < 0) this.values.push({ time, value });
    else this.values.splice(Math.max(0, next - 1), 0, { time, value });
  }
  keyframes(): Array<[number, unknown]> {
    return this.values.map((k) => [k.time, k.value]);
  }
  assignSorted(input: readonly number[] | Array<[number, unknown]>, values?: unknown[]) {
    const times = values
      ? (input as readonly number[])
      : (input as Array<[number, unknown]>).map(([t]) => t);
    const entries = values || (input as Array<[number, unknown]>).map(([, v]) => v);
    if (times.length !== entries.length || times.some((t, i) => i > 0 && t <= times[i - 1]))
      throw Error("Unsorted keyframes");
    this.values = times.map((time, i) => ({ time, value: entries[i] }));
  }
}
export class RealCurve extends Curve {}
export class QuatCurve extends Curve {}
export class ObjectCurve extends Curve {}
export class Quat {
  constructor(
    public x: number,
    public y: number,
    public z: number,
    public w: number,
  ) {}
}
export class Asset {}
export class Node {}
export const CCObject = { Flags: { DontSave: 1, HideInHierarchy: 2 } };
export class AnimationClip extends Asset {
  static WrapMode = {};
}
export const js = { getClassName: (value: object) => value.constructor.name };
export const assetManager = {
  loadAny: () => {
    throw new Error("Asset loading is outside this isolated curve boundary");
  },
};
export const animation = { ColorTrack: class ColorTrack {} };
