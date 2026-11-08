import type { Fault } from "../../shared/errors";
import * as path from "node:path";
import type { PersistenceChanges } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import type { EditorSession } from "../../editor/session";
import type { State } from "../../editor/types";
import * as contract from "../../mcp/contract";
import { assert, caught, check, record, text as requiredText } from "../../shared/errors";
import { parseJson } from "../../shared/json";
import type { Results } from "../../shared/results";
import type { Mutation } from "../../shared/types";
import type { Assets } from "../assets/service";
import type { NodeBatch } from "../nodes/batch";
import { isDump, plain } from "../nodes/properties-codec";
import type { NodeQueries } from "../nodes/queries";
import type { NodeRow } from "../nodes/types";
import type { Documents } from "../scenes/documents";
import type { SourceReferences } from "./references";
import type { PrefabArgs } from "./requests";
import { prefabTerrainGuard, prefabTreeTerrainGuard } from "./terrain-guard";
import type { ProjectInput } from "../assets/input";
import type { NodeTree } from "../nodes/types";
export interface PrefabsDependencies {
  input: ProjectInput["input"];
  asset: Assets["asset"];
  assetFileSnapshot: Assets["assetFileSnapshot"];
  batch: NodeBatch["batch"];
  db: EditorGateway["db"];
  locate: NodeQueries["locate"];
  newUrl: Assets["newUrl"];
  persistence: PersistenceChanges | null;
  propertyTarget: NodeQueries["propertyTarget"];
  results: Results;
  save: Documents["save"];
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
  sourceReferences: SourceReferences["sourceReferences"];
  state: EditorSession["state"];
  subtree: NodeQueries["subtree"];
  switchGuard: Documents["switchGuard"];
  waitAssets: Assets["waitAssets"];
}
export class Prefabs {
  constructor(private deps: PrefabsDependencies) {}
  async managePrefab(a: PrefabArgs, s: State): Promise<Mutation> {
    if (a.action === "create") {
      return this.atomicPrefabConversion(a, s);
    }
    if (a.action === "edit") {
      check(a.operations?.length, "MISSING_ARGUMENT", "operations are required");
      const info = await this.deps.asset(a.asset, true),
        previous = s.asset;
      check(info.url.endsWith(".prefab"), "TYPE_MISMATCH", "Expected .prefab asset");
      if (a.restoreTarget !== false) {
        check(previous, "UNSAVED_TARGET", "Open a saved target before editing another Prefab");
        await this.deps.asset(previous);
      }
      await this.deps.switchGuard(a.dirtyPolicy);
      let value: Mutation | undefined, failure: Fault | undefined;
      let sourceVerified = false;
      let stage = "open-source";
      try {
        if (
          (await this.deps.scene("query-current-scene")) !== info.uuid ||
          !String(await this.deps.scene("query-scene-mode")).includes("prefab")
        ) {
          check(
            (await this.deps.scene("open-scene", info.uuid)) !== false,
            "OPEN_FAILED",
            "Creator rejected Prefab editing mode",
          );
        }
        check(
          (await this.deps.scene("query-current-scene")) === info.uuid &&
            String(await this.deps.scene("query-scene-mode")).includes("prefab"),
          "OPEN_FAILED",
          "Creator did not enter the requested Prefab source",
          { sourceAsset: info.uuid },
        );
        const beforeSource = await this.deps.assetFileSnapshot(info.uuid);
        stage = "edit-and-save-source";
        value = await this.deps.batch(a.operations);
        if (value.contentChanged) {
          const afterSource = await this.deps.assetFileSnapshot(info.uuid);
          check(
            value.saved && beforeSource.hash !== afterSource.hash,
            "PREFAB_SAVE_NOT_PERSISTED",
            "Prefab source did not retain the live edit",
            {
              sourceAsset: info.uuid,
              beforeHash: beforeSource.hash,
              afterHash: afterSource.hash,
            },
          );
          sourceVerified = true;
        }
        // NodeBatch/Documents record only actual saves. A no-op must not claim persistence.
        value = { ...value, sourceVerified };
        stage = "source-references";
        value = await this.deps.sourceReferences(value, info.uuid);
      } catch (errorValue) {
        const error = caught(errorValue);
        error.details = {
          ...error.details,
          stage,
          sourceAsset: info.uuid,
          previousAsset: previous,
        };
        if (value) {
          error.details = { ...error.details, editSaved: sourceVerified, editedAsset: info.uuid };
        }
        failure = error;
      }
      if (a.restoreTarget !== false) {
        try {
          if ((await this.deps.scene("query-current-scene")) !== previous) {
            check(
              (await this.deps.scene("open-scene", previous)) !== false,
              "RESTORE_TARGET_FAILED",
              "Creator rejected the original editing target",
            );
          }
          check(
            (await this.deps.scene("query-current-scene")) === previous,
            "RESTORE_TARGET_FAILED",
            "Creator did not restore the original editing target",
            { previousAsset: previous },
          );
        } catch (errorValue) {
          const error = caught(errorValue);
          if (failure) {
            failure.details = { ...failure.details, restoreError: error.message };
            throw failure;
          }
          error.details = {
            editedAsset: info.uuid,
            editSaved: sourceVerified,
            previousAsset: previous,
          };
          throw error;
        }
      }
      if (failure) {
        throw failure;
      }
      return {
        ...value,
        sourceAsset: info.uuid,
        ...(a.restoreTarget !== false ? { restoredAsset: previous } : {}),
      };
    }
    if (a.action === "save") {
      check(String(s.mode).includes("prefab"), "WRONG_EDIT_MODE", "Open a Prefab source first");
      await this.deps.save();
      return { saved: true };
    }
    if (a.action === "unpack") {
      await this.deps.locate(a.node);
      const sourceAsset = (await this.deps.script("overrides", a.node)).prefab?.asset;
      await this.deps.scene("unlink-prefab", a.node, !!a.recursive);
      await this.deps.save();
      return { modified: 1, saved: true, sourceAsset };
    }
    const info = await this.deps.asset(a.asset, ["edit", "delete"].includes(a.action || ""));
    check(info.url.endsWith(".prefab"), "TYPE_MISMATCH", "Expected .prefab asset");
    if (a.action === "copy") {
      await this.deps.newUrl(requiredText(a.url), ".prefab");
      await this.deps.db("copy-asset", info.url, a.url);
      await this.deps.waitAssets();
      const uuid = await this.deps.db("query-uuid", a.url);
      this.deps.persistence?.saved.add(uuid);
      return { uuid, url: a.url, saved: true, sourceAsset: info.uuid };
    }
    if (a.action === "delete") {
      const users = await this.deps.db("query-asset-users", info.uuid);
      const instances = await this.deps.scene("query-nodes-by-asset-uuid", info.uuid);
      check(
        a.force || (!users?.length && !instances?.length),
        "ASSET_IN_USE",
        "Prefab is referenced; inspect users or set force=true",
        { users, instances },
      );
      check(s.asset !== info.uuid, "ACTIVE_ASSET", "Close the Prefab source before deleting it");
      await this.deps.db("delete-asset", info.url);
      await this.deps.waitAssets();
      this.deps.persistence?.deleted.add(info.uuid);
      return { deleted: info.uuid, saved: true, sourceAsset: info.uuid };
    }
    if (a.action === "instantiate") {
      const value = await this.deps.batch([
        {
          tool: "edit_nodes",
          args: {
            action: "create",
            parent: a.parent,
            tree: { name: path.posix.basename(info.url, ".prefab"), prefab: info.uuid },
          },
        },
      ]);
      return { ...value, sourceAsset: info.uuid };
    }
    if (s.asset !== info.uuid || !String(s.mode).includes("prefab")) {
      await this.deps.switchGuard(a.dirtyPolicy);
      const result = await this.deps.scene("open-scene", info.uuid);
      check(result !== false, "OPEN_FAILED", "Creator rejected Prefab editing mode");
    }
    return { uuid: info.uuid, opened: true, mode: "prefab", sourceAsset: info.uuid };
  }
  private async linkPrefab(a: PrefabArgs, s: State): Promise<Mutation> {
    let uuid = a.node;
    if (!uuid) {
      const result2 = await this.deps.batch([
        {
          tool: "edit_nodes",
          args: { action: "create", tree: a.tree, file: a.file, parent: a.parent },
        },
      ]);
      uuid = result2.objects?.[0]?.uuid;
    }
    await this.deps.locate(uuid);
    prefabTerrainGuard(
      this.deps.subtree(await this.deps.script("flatten"), requiredText(uuid), 10000),
    );
    const result = await this.deps.scene("create-prefab", uuid, a.url);
    check(result !== false, "PREFAB_CREATION_FAILED", "Creator rejected Prefab creation");
    await this.deps.waitAssets();
    const info2 = await this.deps.asset(a.url);
    await this.deps.save();
    const instances = await this.deps.scene("query-nodes-by-asset-uuid", info2.uuid);
    return { uuid: info2.uuid, node: instances?.[0] || uuid, url: info2.url, saved: true };
  }
  async atomicPrefabConversion(a: PrefabArgs, s: State): Promise<Mutation> {
    check(
      s.asset && (await this.deps.db("query-asset-info", s.asset)),
      "UNSAVED_TARGET",
      "Create or save the active document before converting a node to a Prefab",
    );
    await this.deps.newUrl(requiredText(a.url), ".prefab");
    if (a.node) {
      await this.deps.locate(a.node);
      prefabTerrainGuard(this.deps.subtree(await this.deps.script("flatten"), a.node, 10000));
    } else {
      // Resolve file input once so preflight and creation inspect the same tree.
      const tree = a.file ? (this.deps.input(a.file) as NodeTree) : a.tree;
      prefabTreeTerrainGuard(tree);
      a = { ...a, tree, file: undefined };
    }
    const sceneBefore = await this.deps.scene("query-scene-json"),
      checkpoint = await this.deps.script("historyCheckpoint");
    let value: Mutation | undefined;
    try {
      value = await this.createPrefabWithReferences(a, s);
      check(
        (await this.deps.state()).stable,
        "STATE_UNSTABLE",
        "Conversion did not settle before grouping history",
      );
      const history = await this.deps.script(
        "mergeHistoryCheckpoint",
        checkpoint,
        "MCP Prefab conversion and references",
      );
      await this.deps.save();
      await this.deps.script("finishHistoryCheckpoint", checkpoint, false);
      this.deps.persistence?.saved.add(requiredText(value.uuid));
      return {
        ...value,
        ...history,
        sourceAsset: value.uuid,
        assetFileUndo: "asset-file-retained; delete-explicitly-after-checking-users",
      };
    } catch (errorValue) {
      const error = caught(errorValue);
      try {
        await this.deps.scene(
          "soft-reload",
          typeof sceneBefore === "string" ? parseJson(sceneBefore) : sceneBefore,
        );
        await this.deps.script("finishHistoryCheckpoint", checkpoint, true);
        await this.deps.save();
        if (value?.uuid) {
          await this.deps.db("delete-asset", value.url);
          await this.deps.waitAssets();
        }
        error.details = {
          ...error.details,
          sceneRolledBack: true,
          ...(value?.uuid ? { createdAssetRemoved: true } : { inspectCreationUrl: a.url }),
        };
      } catch (rollbackValue) {
        const rollback = caught(rollbackValue);
        error.details = {
          ...error.details,
          sceneRolledBack: false,
          rollbackError: rollback.message,
          inspectCreationUrl: a.url,
        };
      }
      throw error;
    }
  }
  async createPrefabWithReferences(a: PrefabArgs, s: State): Promise<Mutation> {
    if (!a.node) {
      return this.createTreePrefab(a, s);
    }
    const before = await this.deps.script("flatten");
    const subtree = this.deps.subtree(before, a.node, 10000);
    const oldIds = new Set(subtree.flatMap((n) => [n.uuid, ...n.components.map((c) => c.uuid)]));
    const references: Array<{
      uuid: string;
      path: string;
      old: string;
    }> = [];
    const collect = (value: unknown, propPath: string, node: string): void => {
      if (!value || typeof value !== "object") {
        return;
      }
      if (isDump(value)) {
        if (value.readonly) {
          return;
        }
        const v = plain(value);
        if (
          v &&
          typeof v === "object" &&
          "uuid" in v &&
          typeof v.uuid === "string" &&
          oldIds.has(v.uuid)
        ) {
          references.push({ uuid: node, path: propPath, old: v.uuid });
          return;
        }
        collect(value.value, propPath, node);
        return;
      }
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        if (["uuid", "_id", "__proto__", "constructor", "prototype"].includes(key)) {
          continue;
        }
        collect(child, propPath ? propPath + "." + key : key, node);
      }
    };
    for (const row of before) {
      if (!oldIds.has(row.uuid)) {
        collect(await this.deps.scene("query-node", row.uuid), "", row.uuid);
      }
    }
    const value = await this.linkPrefab(a, s);
    const after = this.deps.subtree(await this.deps.script("flatten"), value.node, 10000);
    const shape = (rows: NodeRow[]) => {
      const keys = new Map<string, string>(),
        counts = new Map<string | null, number>(),
        out = new Map<string, NodeRow>();
      for (const row of rows) {
        const index = counts.get(row.parent) || 0;
        counts.set(row.parent, index + 1);
        const key =
          row.parent && keys.has(row.parent) ? keys.get(row.parent) + "/" + index : "root";
        keys.set(row.uuid, key);
        out.set(key, row);
      }
      return out;
    };
    const oldShape = shape(subtree),
      newShape = shape(after),
      uuidMap: Record<string, string> = {};
    for (const [key, old] of oldShape) {
      const next = assert(
        newShape.get(key),
        "REFERENCE_REMAP_FAILED",
        "Converted Prefab hierarchy does not match its source",
        { key, prefab: value.uuid },
      );
      uuidMap[old.uuid] = next.uuid;
      const indices = new Map<string, number>();
      for (const component of old.components) {
        const index = indices.get(component.type) || 0;
        indices.set(component.type, index + 1);
        const match = next.components.filter((c) => c.type === component.type)[index];
        check(match, "REFERENCE_REMAP_FAILED", "Converted Prefab lost a component", {
          component: component.uuid,
          type: component.type,
        });
        uuidMap[component.uuid] = match.uuid;
      }
    }
    const edits = references.map((r) => ({
      uuid: r.uuid,
      path: r.path,
      value: {
        uuid: assert(uuidMap[r.old], "REFERENCE_REMAP_FAILED", "Missing converted UUID", r),
      },
    }));
    if (edits.length) {
      await this.deps.batch([{ tool: "set_properties", args: { edits } }]);
    }
    for (const edit of edits) {
      const target = await this.deps.propertyTarget(edit.uuid, edit.path);
      check(
        record(plain(target.dump)).uuid === edit.value.uuid,
        "REFERENCE_REMAP_FAILED",
        "External reference did not survive Prefab conversion",
        { edit },
      );
    }
    return {
      ...value,
      uuidMap,
      remappedReferences: edits.length,
      savedAsset: value.uuid,
      activeAsset: await this.deps.scene("query-current-scene"),
      activeTargetChanged: false,
    };
  }
  async createTreePrefab(a: PrefabArgs, s: State): Promise<Mutation> {
    // Tree creation has no existing external references; the base path is sufficient.
    const value = await this.linkPrefab(a, s);
    return {
      ...value,
      remappedReferences: 0,
      savedAsset: value.uuid,
      activeAsset: await this.deps.scene("query-current-scene"),
      activeTargetChanged: false,
    };
  }
  async synchronizeSource(uuid: string) {
    const info = await this.deps.asset(uuid, true);
    await this.deps.waitAssets();
    await this.deps.db("reimport-asset", info.url);
    await this.deps.waitAssets();
    const current = await this.deps.scene("query-current-scene");
    const json = await this.deps.scene("query-scene-json");
    check(
      (await this.deps.scene("soft-reload", typeof json === "string" ? parseJson(json) : json)) !==
        false,
      "PREFAB_SYNC_FAILED",
      "Creator rejected source synchronization",
    );
    check(
      (await this.deps.scene("query-current-scene")) === current,
      "EDIT_CONTEXT_CHANGED",
      "Source synchronization changed the target",
    );
    await this.deps.save();
    const state = await this.deps.state();
    check(state.stable, "STATE_UNSTABLE", "Source synchronization did not settle");
  }
  async overrideEdit(a: PrefabArgs, s: State): Promise<Mutation> {
    const override = await this.deps.script("overrides", a.node);
    check(override.prefab?.asset, "NOT_PREFAB_INSTANCE", "Target is not a linked Prefab instance");
    const asset = override.prefab.asset,
      sourceBefore = await this.deps.assetFileSnapshot(asset);
    const instanceBefore = await this.deps.scene("query-scene-json");
    await this.deps.locate(a.node);
    const currentOverride = await this.deps.script("overrides", a.node);
    check(
      currentOverride.prefab?.asset,
      "NOT_PREFAB_INSTANCE",
      "Target is not a linked Prefab instance",
    );
    if (a.action === "apply" || a.action === "apply_removed_component") {
      await this.deps.asset(currentOverride.prefab.asset, true);
    }
    const msg = {
      apply: "apply-prefab",
      revert: "restore-prefab",
      apply_removed_component: "apply-removed-component",
      revert_removed_component: "revert-removed-component",
    }[
      requiredText(a.action) as
        | "apply"
        | "revert"
        | "apply_removed_component"
        | "revert_removed_component"
    ];
    if ((a.action || "").includes("removed_component")) {
      check(a.fileId, "MISSING_ARGUMENT", "fileId is required");
      check(
        currentOverride.removedComponents.some(
          (c) => c.fileID === a.fileId && (!c.node || c.node === a.node),
        ),
        "OVERRIDE_NOT_FOUND",
        "Removed component override not found",
      );
    }
    const nativeResult =
      a.action === "revert"
        ? await this.deps.script("revertPrefab", a.node)
        : await this.deps.scene(msg, a.node, ...(a.fileId ? [a.fileId] : []));
    await this.deps.save();
    const value = { modified: nativeResult === false ? 0 : 1, saved: true };
    if (a.action === "apply" || a.action === "apply_removed_component") {
      this.deps.persistence?.saved.add(asset);
      await this.synchronizeSource(asset);
    }
    const sourceAfter = await this.deps.assetFileSnapshot(asset),
      instanceAfter = await this.deps.scene("query-scene-json");
    const contentHash = (v: unknown) => contract.hash(typeof v === "string" ? parseJson(v) : v);
    const sourceChanged = sourceBefore.hash !== sourceAfter.hash,
      instanceChanged = contentHash(instanceBefore) !== contentHash(instanceAfter);
    const after = await this.deps.script("overrides", a.node);
    return {
      ...value,
      modified: Number(sourceChanged || instanceChanged),
      sourceChanged,
      instanceChanged,
      sourceAsset: asset,
      sourceContentHashBefore: sourceBefore.hash,
      sourceContentHashAfter: sourceAfter.hash,
      modifiedUnit: "target",
      rootPlacementPreserved: a.action === "revert",
      remainingPropertyOverrides: after.prefab?.instance?.propertyOverrides?.length || 0,
      remainingRemovedComponents: after.removedComponents?.length || 0,
    };
  }
  async queryOverrides(a: PrefabArgs, s: State): Promise<Mutation> {
    await this.deps.locate(a.node);
    return this.deps.results.bounded(
      {
        ...(await this.deps.script("overrides", a.node)),
        revision: s.revision,
        context: s.context,
      },
      a,
    );
  }
}
