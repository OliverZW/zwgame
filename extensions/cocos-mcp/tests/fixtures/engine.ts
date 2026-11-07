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
    this.values.push({ time, value });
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
