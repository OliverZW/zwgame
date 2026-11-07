import * as fs from "node:fs";
import * as path from "node:path";
import type { PersistenceChanges } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import type { State } from "../../editor/types";
import { hash } from "../../mcp/contract";
import { assert, caught, check, record, text } from "../../shared/errors";
import { projectFile } from "../../shared/files";
import type { Results } from "../../shared/results";
import type { Mutation } from "../../shared/types";
import type { Assets } from "../assets/service";
import type { NodeBatch } from "../nodes/batch";
import { plain } from "../nodes/properties-codec";
import type { NodeQueries } from "../nodes/queries";
import type { Operation, PropertyEdit } from "../nodes/types";
import type { Documents } from "../scenes/documents";
import type { AnimationArgs, AnimationPayload, PreparedAnimation } from "./requests";
export interface AnimationContext {
  asset: Assets["asset"];
  batch: NodeBatch["batch"];
  db: EditorGateway["db"];
  deleteAsset: Assets["deleteAsset"];
  locate: NodeQueries["locate"];
  newUrl: Assets["newUrl"];
  persistence: PersistenceChanges | null;
  propertyTarget: NodeQueries["propertyTarget"];
  results: Results;
  root: string;
  save: Documents["save"];
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
  waitAssets: Assets["waitAssets"];
}
function source(adapter: AnimationContext, file: string): string {
  const safe = projectFile(adapter.root, file);
  check(fs.statSync(safe).size <= 16777216, "INPUT_TOO_LARGE", "Animation source exceeds 16 MiB");
  return fs.readFileSync(safe, "utf8");
}
async function prepare(
  adapter: AnimationContext,
  payload: AnimationPayload,
): Promise<PreparedAnimation> {
  return adapter.script("prepareAnimation", payload);
}
export async function manageAnimation(
  adapter: AnimationContext,
  a: AnimationArgs,
  state: State,
): Promise<Mutation> {
  if (a.action === "create") {
    const url = text(a.url, "url");
    await adapter.newUrl(url, ".anim");
    const prepared = await prepare(adapter, {
      action: "create",
      clip: { name: path.posix.basename(url, ".anim"), ...a.clip },
      changes: a.changes,
    });
    const created = await adapter.db("create-asset", url, prepared.serialized);
    await adapter.waitAssets();
    const info = await adapter.asset(created?.uuid || url, true);
    try {
      const bytes = source(adapter, info.file || (await adapter.db("query-path", info.uuid))),
        actual = await prepare(adapter, { action: "get", serialized: bytes });
      check(
        hash(actual.document) === hash(prepared.document),
        "ANIMATION_VALUE_REJECTED",
        "Created animation did not survive import",
      );
      adapter.persistence?.saved.add(info.uuid);
      return {
        uuid: info.uuid,
        url: info.url,
        verified: true,
        clipRevision: hash(bytes),
        modified: 1,
      };
    } catch (value) {
      const error = caught(value);
      try {
        await adapter.db("delete-asset", info.url);
        await adapter.waitAssets();
        error.details = { ...error.details, createdAssetRemoved: true };
      } catch (cleanup) {
        error.details = {
          ...error.details,
          createdAsset: info.uuid,
          cleanupError: caught(cleanup).message,
        };
      }
      throw error;
    }
  }
  const info = await adapter.asset(a.asset, ["edit", "delete"].includes(a.action));
  check(
    info.type === "cc.AnimationClip" || info.extends?.includes("cc.AnimationClip"),
    "TYPE_MISMATCH",
    "Expected cc.AnimationClip",
  );
  check(
    !info.isSubAsset && !info.uuid.includes("@") && info.url.endsWith(".anim"),
    "UNSUPPORTED_ANIMATION_ASSET",
    "Only standalone .anim assets are supported",
  );
  if (a.action === "delete") {
    const result = await adapter.deleteAsset(info, a.force, state, ".anim");
    adapter.persistence?.deleted.add(info.uuid);
    return result;
  }
  if (a.action === "copy") {
    const url = text(a.url, "url");
    await adapter.newUrl(url, ".anim");
    await adapter.db("copy-asset", info.url, url);
    await adapter.waitAssets();
    const uuid = await adapter.db("query-uuid", url);
    adapter.persistence?.saved.add(uuid);
    return { uuid, url, sourceAsset: info.uuid, modified: 1 };
  }
  if (a.action === "bind" || a.action === "unbind") {
    return bind(adapter, a, info.uuid);
  }
  const file = info.file || (await adapter.db("query-path", info.uuid)),
    before = source(adapter, file),
    clipRevision = hash(before),
    read = await prepare(adapter, { action: "get", serialized: before });
  if (a.action === "get") {
    const meta = {
      uuid: info.uuid,
      url: info.url,
      revision: state.revision,
      clipRevision,
      clip: read.document.clip,
    };
    const part = a.part || "summary";
    if (part === "summary") {
      return adapter.results.bounded(
        {
          ...meta,
          trackCount: read.document.tracks.length,
          eventCount: read.document.events.length,
        },
        a,
      );
    }
    if (part === "events") {
      return adapter.results.page(read.document.events, a, meta);
    }
    const tracks =
      a.track === undefined
        ? read.document.tracks
        : read.document.tracks.filter((t) => t.index === a.track);
    check(a.track === undefined || tracks.length, "OUT_OF_RANGE", "Track index out of range");
    if (part === "tracks") {
      return adapter.results.page(
        tracks.map((t) => ({
          ...t,
          channels: t.channels.map((c) => ({ index: c.index, keyCount: c.keys.length })),
        })),
        a,
        meta,
      );
    }
    if (a.channel !== undefined) {
      check(
        tracks.some((t) => t.channels.some((c) => c.index === a.channel)),
        "OUT_OF_RANGE",
        "Channel index out of range",
      );
    }
    if (a.track !== undefined) {
      check(
        tracks[0].supported,
        "UNSUPPORTED_ANIMATION_TRACK",
        "Cannot read keys for unsupported track",
      );
    }
    const keys = tracks.flatMap((t) =>
      t.channels
        .filter((c) => a.channel === undefined || c.index === a.channel)
        .flatMap((c) => c.keys.map((k) => ({ ...k, track: t.index, channel: c.index }))),
    );
    return adapter.results.page(keys, a, meta);
  }
  check(
    a.action === "edit" && a.changes?.length,
    "MISSING_ARGUMENT",
    "Animation edit requires changes",
  );
  check(
    a.expectedClipRevision === clipRevision,
    "CLIP_REVISION_CONFLICT",
    "Animation changed; read clip again",
    { clipRevision },
  );
  const prepared = await prepare(adapter, {
    action: "edit",
    serialized: before,
    changes: a.changes,
  });
  if (hash(prepared.document) === hash(read.document)) {
    return { uuid: info.uuid, modified: 0, noOp: true, verified: true, clipRevision };
  }
  check(
    hash(source(adapter, file)) === clipRevision,
    "CLIP_REVISION_CONFLICT",
    "Animation changed while preparing edit",
  );
  try {
    await adapter.db("save-asset", info.url, prepared.serialized);
    await adapter.waitAssets();
    await adapter.db("reimport-asset", info.url);
    await adapter.waitAssets();
    const actualBytes = source(adapter, file),
      actual = await prepare(adapter, { action: "get", serialized: actualBytes });
    check(
      hash(actual.document) === hash(prepared.document),
      "ANIMATION_VALUE_REJECTED",
      "Animation did not survive reimport",
      { expected: hash(prepared.document), actual: hash(actual.document) },
    );
    adapter.persistence?.saved.add(info.uuid);
    return {
      uuid: info.uuid,
      modified: a.changes.length,
      verified: true,
      clipRevision: hash(actualBytes),
      assetUndo: "failure-compensation-only",
    };
  } catch (value) {
    const error = caught(value);
    try {
      await adapter.db("save-asset", info.url, before);
      await adapter.waitAssets();
      error.details = { ...error.details, rolledBack: source(adapter, file) === before };
    } catch (rollback) {
      error.details = {
        ...error.details,
        rolledBack: false,
        rollbackError: caught(rollback).message,
      };
    }
    throw error;
  }
}
async function bind(adapter: AnimationContext, a: AnimationArgs, asset: string): Promise<Mutation> {
  const ref = (value: unknown): string | null => {
    if (!value || typeof value !== "object") {
      return null;
    }
    const uuid = record(value).uuid;
    return typeof uuid === "string" && uuid ? uuid : null;
  };
  let component = a.component,
    node = a.node,
    created = false;
  if (component) {
    const loc = await adapter.locate(component),
      dump = await adapter.scene("query-node", loc.node);
    check(
      loc.componentIndex >= 0 && dump.__comps__[loc.componentIndex].type === "cc.Animation",
      "TYPE_MISMATCH",
      "Expected cc.Animation component",
    );
    node = loc.node;
    if (a.node) {
      check(a.node === node, "TARGET_MISMATCH", "node and component refer to different nodes");
    }
  } else {
    node = text(node, "node");
    const loc = await adapter.locate(node);
    check(loc.componentIndex < 0, "TYPE_MISMATCH", "node must identify a node");
    const row = assert(
        (await adapter.script("flatten")).find((n) => n.uuid === node),
        "TARGET_NOT_FOUND",
        "Node not found",
      ),
      matches = row.components.filter((c) => c.type === "cc.Animation");
    check(matches.length <= 1, "AMBIGUOUS_COMPONENT", "Specify Animation component UUID");
    component = matches[0]?.uuid;
    created = !component;
    check(component || a.action === "bind", "COMPONENT_NOT_FOUND", "Node has no cc.Animation");
  }
  const old: Array<string | null> = [];
  let currentDefault: string | null = null;
  if (component) {
    const value = plain((await adapter.propertyTarget(component, "clips")).dump);
    check(Array.isArray(value), "TYPE_MISMATCH", "Animation clips is not an array");
    old.push(...(value as unknown[]).map(ref));
    currentDefault = ref(plain((await adapter.propertyTarget(component, "defaultClip")).dump));
  }
  const clips =
    a.action === "unbind"
      ? old.filter((x) => x !== asset)
      : a.bindingMode === "replace"
        ? [asset]
        : old.includes(asset)
          ? [...old]
          : [...old, asset];
  const target = component || "$animation";
  const edits: PropertyEdit[] = [
    { uuid: target, path: "clips", value: clips.map((uuid) => (uuid ? { uuid } : null)) },
  ];
  let expectedDefault = currentDefault;
  if (a.action === "bind" && a.defaultClip === true) {
    expectedDefault = asset;
    edits.push({ uuid: target, path: "defaultClip", value: { uuid: asset } });
  } else if (
    (a.action === "unbind" && currentDefault === asset) ||
    (a.bindingMode === "replace" && currentDefault && !clips.includes(currentDefault))
  ) {
    expectedDefault = null;
    edits.push({ uuid: target, path: "defaultClip", value: null });
  }
  if (a.playOnLoad !== undefined) {
    edits.push({ uuid: target, path: "playOnLoad", value: a.playOnLoad });
  }
  const operations: Operation[] = created
    ? [
        {
          tool: "edit_components",
          args: { edits: [{ action: "add", node, type: "cc.Animation", id: "animation" }] },
        },
      ]
    : [];
  operations.push({ tool: "set_properties", args: { edits } });
  const before = await adapter.scene("query-scene-json"),
    checkpoint = await adapter.script("historyCheckpoint");
  let committed = false;
  try {
    const result = await adapter.batch(operations);
    committed = true;
    const uuid = text(component || result.ids?.animation, "Animation component");
    const actual = plain((await adapter.propertyTarget(uuid, "clips")).dump);
    check(
      Array.isArray(actual) && hash(actual.map(ref)) === hash(clips),
      "ANIMATION_BINDING_REJECTED",
      "Animation clips did not survive save",
    );
    check(
      ref(plain((await adapter.propertyTarget(uuid, "defaultClip")).dump)) === expectedDefault,
      "ANIMATION_BINDING_REJECTED",
      "Default clip did not survive save",
    );
    if (a.playOnLoad !== undefined) {
      check(
        plain((await adapter.propertyTarget(uuid, "playOnLoad")).dump) === a.playOnLoad,
        "ANIMATION_BINDING_REJECTED",
        "playOnLoad did not survive save",
      );
    }
    await adapter.script("finishHistoryCheckpoint", checkpoint, false);
    return {
      ...result,
      component: uuid,
      componentCreated: created,
      sourceAsset: asset,
      verified: true,
    };
  } catch (value) {
    const error = caught(value);
    try {
      if (committed) {
        check(
          (await adapter.scene(
            "soft-reload",
            typeof before === "string" ? JSON.parse(before) : before,
          )) !== false,
          "ROLLBACK_REJECTED",
          "Creator rejected binding rollback",
        );
        await adapter.script("finishHistoryCheckpoint", checkpoint, true);
        await adapter.save();
        error.details = { ...error.details, rolledBack: true };
      } else {
        await adapter.script("finishHistoryCheckpoint", checkpoint, false);
      }
    } catch (rollback) {
      error.details = {
        ...error.details,
        rolledBack: false,
        rollbackError: caught(rollback).message,
      };
    }
    throw error;
  }
}
