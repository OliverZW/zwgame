import type { PersistenceChanges } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import { check, fail, text as requiredText } from "../../shared/errors";
import { parseJson } from "../../shared/json";
import type { Mutation } from "../../shared/types";
import type { Assets } from "../assets/service";
import type { SceneArgs } from "./requests";
export interface DocumentsDependencies {
  db: EditorGateway["db"];
  persistence: PersistenceChanges | null;
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
  waitAssets: Assets["waitAssets"];
}
export class Documents {
  constructor(private deps: DocumentsDependencies) {}
  async save() {
    const current = await this.deps.scene("query-current-scene");
    check(
      current && (await this.deps.db("query-asset-info", current)),
      "UNSAVED_TARGET",
      "Save the untitled editing target in Creator before editing it through MCP",
    );
    // Use the native existing-target save in Prefab mode and bind it to the
    // document observed above instead of allowing a save-as UI workflow.
    const mode = await this.deps.scene("query-scene-mode");
    const result = String(mode).includes("prefab")
      ? await this.deps.script("saveEditingTarget", current)
      : await this.deps.scene("save-scene", false);
    check(result !== false, "SAVE_FAILED", "Creator did not save the editing target");
    await this.deps.waitAssets();
    check(
      (await this.deps.scene("query-current-scene")) === current,
      "EDIT_CONTEXT_CHANGED",
      "Editing target changed during save; inspect the original asset before retrying",
      { expectedAsset: current, saveCompleted: true },
    );
    check(
      !(await this.deps.scene("query-dirty")),
      "SAVE_FAILED",
      "Editing target remains dirty after save",
    );
    this.deps.persistence?.saved.add(requiredText(current));
  }
  async switchGuard(policy: string = "error") {
    if (!(await this.deps.scene("query-dirty"))) {
      return;
    }
    if (policy === "save") {
      return this.save();
    }
    if (policy === "discard") {
      const asset = await this.deps.scene("query-current-scene");
      check(asset, "UNSAVED_TARGET", "Cannot discard an untitled target automatically");
      const raw = await this.deps.db("query-asset-data", asset);
      check(raw, "ASSET_NOT_FOUND", "Cannot reload persisted content");
      await this.deps.scene("soft-reload", typeof raw === "string" ? parseJson(raw) : raw);
      return;
    }
    fail("DIRTY_CONFLICT", "Editing target has unsaved changes; set dirtyPolicy=save or discard");
  }
  async editHistory(a: SceneArgs): Promise<Mutation> {
    await this.deps.scene(requiredText(a.action));
    await this.save();
    return { action: a.action, saved: true };
  }
}
