import { check, record } from "../../shared/errors";
import type { Assets } from "../assets/service";
import { isDump } from "./properties-codec";
import type { Dump } from "./types";
export interface AssetReferenceContext {
  asset: Assets["asset"];
}
const resources = new Set([
  "cc.Material",
  "cc.AnimationClip",
  "cc.Texture2D",
  "cc.TextureCube",
  "cc.RenderTexture",
  "cc.SpriteFrame",
  "cc.Mesh",
  "cc.Prefab",
  "cc.SceneAsset",
  "cc.EffectAsset",
]);
export async function validateAssetReferences(
  adapter: AssetReferenceContext,
  template: Dump,
  value: unknown,
): Promise<void> {
  if (template.isArray) {
    check(Array.isArray(value), "TYPE_MISMATCH", "Expected array");
    const originals: unknown[] = Array.isArray(template.value) ? template.value : [];
    for (const [item, index] of (value as unknown[]).map((item, index) => [item, index] as const)) {
      const slot = originals[index],
        element = isDump(slot)
          ? slot
          : template.elementTypeData || { type: template.type, value: null };
      await validateAssetReferences(adapter, element, item);
    }
    return;
  }
  if (value === null) {
    return;
  }
  if (resources.has(template.type || "")) {
    const ref = record(value),
      uuid = ref.uuid;
    check(typeof uuid === "string", "TYPE_MISMATCH", "Asset reference requires uuid");
    if (uuid === "") {
      return;
    }
    const info = await adapter.asset(uuid);
    check(
      info.type === template.type || info.extends?.includes(template.type!),
      "TYPE_MISMATCH",
      "Asset type does not match property",
      { expected: template.type, actual: info.type },
    );
    return;
  }
  if (
    value &&
    typeof value === "object" &&
    template.value &&
    typeof template.value === "object" &&
    !Array.isArray(value)
  ) {
    const original = record(template.value);
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const child = original[key];
      if (isDump(child)) {
        await validateAssetReferences(adapter, child, item);
      }
    }
  }
}
