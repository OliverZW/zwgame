import * as fs from "node:fs";
import * as path from "node:path";
import type { PersistenceChanges } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import type { State } from "../../editor/types";
import { assert, caught, check, text as requiredText } from "../../shared/errors";
import { projectFile } from "../../shared/files";
import { parseJson } from "../../shared/json";
import { objectTable, tableReference } from "../../shared/serialization";
import type { Data, Mutation } from "../../shared/types";
import type { Assets } from "../assets/service";
import type { NodeBatch } from "../nodes/batch";
import type { Documents } from "./documents";
import type { SceneArgs } from "./requests";
export interface ScenesDependencies {
  asset: Assets["asset"];
  batch: NodeBatch["batch"];
  db: EditorGateway["db"];
  deleteAsset: Assets["deleteAsset"];
  newUrl: Assets["newUrl"];
  persistence: PersistenceChanges | null;
  root: string;
  save: Documents["save"];
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
  switchGuard: Documents["switchGuard"];
  waitAssets: Assets["waitAssets"];
}
export class Scenes {
  constructor(private deps: ScenesDependencies) {}
  async manageScene(a: SceneArgs, s: State): Promise<Mutation> {
    if (a.action === "delete") {
      const value = await this.deps.deleteAsset(
        await this.deps.asset(a.asset, true),
        a.force,
        s,
        ".scene",
      );
      this.deps.persistence?.deleted.add(value.deleted);
      return value;
    }
    if (["save", "save_as", "configure", "close"].includes(a.action || "")) {
      check(
        !String(s.mode).includes("prefab"),
        "WRONG_EDIT_MODE",
        "manage_scene only operates on scenes; use manage_prefab for the active Prefab",
      );
    }
    if (a.action === "save_as") {
      return this.saveSceneCopy(a, s);
    }
    if (a.action === "save") {
      await this.deps.save();
      return { saved: true };
    }
    if (a.action === "configure") {
      return this.deps.batch([{ tool: "set_properties", args: { edits: a.edits || [] } }]);
    }
    if (a.action === "create") {
      await this.deps.newUrl(requiredText(a.url), ".scene");
      await this.deps.switchGuard(a.dirtyPolicy);
      const data = await this.deps.script(
        "createScene",
        path.posix.basename(requiredText(a.url), ".scene"),
        a.mode || "3d",
      );
      const info2 = await this.deps.db(
        "create-asset",
        a.url,
        typeof data === "string" ? data : JSON.stringify(data),
      );
      await this.deps.waitAssets();
      const asset = await this.deps.asset(info2?.uuid || a.url);
      await this.deps.scene("open-scene", asset.uuid);
      this.deps.persistence?.saved.add(asset.uuid);
      return { uuid: asset.uuid, url: a.url, saved: true };
    }
    await this.deps.switchGuard(a.dirtyPolicy);
    if (a.action === "close") {
      const previous = await this.deps.scene("query-current-scene");
      await this.deps.scene("close-scene");
      if ((await this.deps.scene("query-current-scene")) === previous) {
        const result2 = await this.deps.scene("load-empty-scene");
        check(
          result2 !== false,
          "CLOSE_FAILED",
          "Creator could not close the current editing document",
        );
      }
      return { closed: true };
    }
    const info = await this.deps.asset(a.asset);
    check(info.url.endsWith(".scene"), "TYPE_MISMATCH", "Expected .scene");
    const result = await this.deps.scene("open-scene", info.uuid);
    check(result !== false, "OPEN_FAILED", "Creator rejected scene");
    return { uuid: info.uuid, opened: true };
  }
  async saveSceneCopy(a: SceneArgs, s: State): Promise<Mutation> {
    await this.deps.newUrl(requiredText(a.url), ".scene");
    const raw = await this.deps.scene("query-scene-json");
    const copy = objectTable(typeof raw === "string" ? raw : parseJson(JSON.stringify(raw)));
    check(Array.isArray(copy), "UNSUPPORTED_SERIALIZATION", "Expected Creator scene object table");
    const asset = assert(
      copy.find((v) => v.__type__ === "cc.SceneAsset"),
      "UNSUPPORTED_SERIALIZATION",
      "Missing SceneAsset",
    );
    const root = assert(
      tableReference(copy, asset.scene),
      "UNSUPPORTED_SERIALIZATION",
      "Missing Scene root",
    );
    check(
      root?.__type__ === "cc.Scene",
      "UNSUPPORTED_SERIALIZATION",
      "Scene root is not present in its object table",
    );
    const prefabInfo = tableReference(copy, root._prefab);
    const name = path.posix.basename(requiredText(a.url), ".scene");
    asset._name = name;
    root._name = name;
    root._id = "";
    if (prefabInfo?.__type__ === "cc.PrefabInfo") {
      prefabInfo.fileId = "";
      prefabInfo.root = null;
      prefabInfo.asset = null;
      prefabInfo.instance = null;
    }
    const created = await this.deps.db("create-asset", a.url, JSON.stringify(copy));
    await this.deps.waitAssets();
    const info = await this.deps.asset(created?.uuid || a.url, true);
    try {
      root._id = info.uuid;
      if (prefabInfo?.__type__ === "cc.PrefabInfo") {
        prefabInfo.fileId = info.uuid;
      }
      await this.deps.db("save-asset", info.url, JSON.stringify(copy));
      await this.deps.waitAssets();
      const file = projectFile(
        this.deps.root,
        info.file || (await this.deps.db("query-path", info.uuid)),
      );
      const persisted = objectTable(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
      const persistedAsset = persisted.find((v: Data) => v?.__type__ === "cc.SceneAsset");
      const persistedRoot = assert(
        tableReference(persisted, persistedAsset?.scene),
        "SCENE_COPY_IDENTITY_REJECTED",
        "Missing persisted Scene root",
      );
      const persistedInfo = tableReference(persisted, persistedRoot._prefab);
      check(
        persistedRoot?._id === info.uuid && (!persistedInfo || persistedInfo.fileId === info.uuid),
        "SCENE_COPY_IDENTITY_REJECTED",
        "Scene copy retained the wrong root identity",
      );
    } catch (errorValue) {
      const error = caught(errorValue);
      try {
        await this.deps.db("delete-asset", info.url);
        await this.deps.waitAssets();
        error.details = { ...error.details, copyRemoved: true };
      } catch (cleanupValue) {
        const cleanup = caught(cleanupValue);
        error.details = {
          ...error.details,
          createdAsset: info.uuid,
          cleanupError: cleanup.message,
        };
      }
      throw error;
    }
    this.deps.persistence?.saved.add(info.uuid);
    return {
      uuid: info.uuid,
      url: info.url,
      sourceAsset: s.asset,
      independentRootIdentity: true,
      activeTargetChanged: false,
    };
  }
}
