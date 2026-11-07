import type { EditorGateway } from "../../editor/gateway";
import { check, fail, text as requiredText } from "../../shared/errors";
import { parseJson } from "../../shared/json";
import type { Data, Mutation } from "../../shared/types";
import { sourceLocator } from "./locators";
import type { Locator } from "./types";
export interface SourceReferencesDependencies {
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
}
export class SourceReferences {
  constructor(private deps: SourceReferencesDependencies) {}
  async resolveReference(value: string) {
    if (typeof value !== "string" || !value.startsWith("mcp-ref:")) {
      return value;
    }
    check(value.length <= 16384, "INVALID_REFERENCE", "Source reference is too large");
    let reference: Locator & {
      asset: string;
    };
    try {
      reference = sourceLocator(
        parseJson(Buffer.from(value.slice(8), "base64url").toString("utf8")),
      );
    } catch {
      fail("INVALID_REFERENCE", "Malformed source reference");
    }
    check(
      reference?.asset &&
        ["cc.Node", ...(typeof reference?.type === "string" ? [reference.type] : [])].includes(
          reference.type,
        ),
      "INVALID_REFERENCE",
      "Invalid source reference",
    );
    const active = await this.deps.scene("query-current-scene");
    check(
      active === reference.asset,
      "WRONG_EDIT_TARGET",
      "Open the referenced source or use manage_prefab.edit with its asset",
      { expectedAsset: reference.asset, activeAsset: active },
    );
    return this.deps.script("resolveLocator", reference);
  }
  async resolveValues(value: unknown): Promise<unknown> {
    if (Array.isArray(value)) {
      return Promise.all((value as unknown[]).map((x) => this.resolveValues(x)));
    }
    if (value && typeof value === "object") {
      const out: Data = {};
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        check(
          !["__proto__", "constructor", "prototype"].includes(key),
          "INVALID_PATH",
          "Invalid object field",
        );
        out[key] =
          key === "uuid" && typeof child === "string"
            ? await this.resolveReference(child)
            : await this.resolveValues(child);
      }
      return out;
    }
    return value;
  }
  async sourceReferences(value: Mutation, asset: string): Promise<Mutation> {
    const uuids = [
      ...new Set(
        [
          ...Object.values(value.ids || {}),
          ...(value.objects || []).flatMap((o) => [o.uuid, o.node, ...(o.uuids || [])]),
        ].filter(Boolean),
      ),
    ];
    const descriptions = uuids.length ? await this.deps.script("describeTargets", uuids) : [];
    const references = new Map(
      descriptions.map((locator) => [
        locator.liveUuid,
        "mcp-ref:" +
          Buffer.from(JSON.stringify({ asset, ...locator, liveUuid: undefined })).toString(
            "base64url",
          ),
      ]),
    );
    return {
      ...value,
      ids: Object.fromEntries(
        Object.entries(value.ids || {}).map(([id, uuid]) => [id, references.get(uuid) || uuid]),
      ),
      objects: (value.objects || []).map((object) => ({
        ...object,
        uuid: references.get(requiredText(object.uuid)) || object.uuid,
        transientUuid: object.uuid,
        ...(object.node ? { node: references.get(object.node) || object.node } : {}),
        ...(object.uuids ? { uuids: object.uuids.map((id) => references.get(id) || id) } : {}),
      })),
      sourceReferences: descriptions.map((locator) => ({
        ...locator,
        reference: references.get(locator.liveUuid),
        asset,
      })),
      referenceLifetime: "asset-scoped; fileId preferred, guarded hierarchy fallback",
    };
  }
}
