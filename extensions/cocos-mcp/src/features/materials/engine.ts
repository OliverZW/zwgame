import * as cc from "cc";
import { check } from "../../shared/errors";
export function createMaterial(name: string, effectName: string, technique: number) {
  const material = new cc.Material();
  material.name = name;
  try {
    material.initialize({ effectName, technique });
    check(material.effectAsset, "INVALID_EFFECT", "Material effect is unavailable", { effectName });
    check(
      Number.isInteger(technique) &&
        technique >= 0 &&
        technique < (material.effectAsset.techniques?.length || 0),
      "OUT_OF_RANGE",
      "Material technique is unavailable",
      { technique },
    );
    check(
      typeof EditorExtends.serialize === "function",
      "UNSUPPORTED_CAPABILITY",
      "Editor material serializer unavailable",
    );
    const data = EditorExtends.serialize(material);
    return typeof data === "string" ? data : JSON.stringify(data);
  } finally {
    material.destroy();
  }
}
