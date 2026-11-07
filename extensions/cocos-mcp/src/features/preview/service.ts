import type { EditorGateway } from "../../editor/gateway";
import type { EditorSession } from "../../editor/session";
import type { State } from "../../editor/types";
import { caught, check, text as requiredText } from "../../shared/errors";
import type { Results } from "../../shared/results";
import type { Mutation } from "../../shared/types";
import type { Assets } from "../assets/service";
import type { Documents } from "../scenes/documents";
import type { PreviewArgs } from "./requests";
import type { RuntimePreview } from "./runtime";
export interface PreviewDependencies {
  asset: Assets["asset"];
  req: EditorGateway["req"];
  results: Results;
  runtimePreview: RuntimePreview;
  save: Documents["save"];
  scene: EditorGateway["scene"];
  switchGuard: Documents["switchGuard"];
  waitCompile: EditorSession["waitCompile"];
}
export class Preview {
  constructor(private deps: PreviewDependencies) {}
  async runPreview(a: PreviewArgs, s: State): Promise<Mutation> {
    const mode = a.mode || "browser",
      action = a.action || "start";
    if (mode === "browser") {
      if (action === "status") {
        return this.deps.runtimePreview.snapshot();
      }
      if (action === "stop") {
        return this.deps.runtimePreview.stop();
      }
      if (action === "logs") {
        return this.deps.results.page(this.deps.runtimePreview.logs, a, {
          sessionId: this.deps.runtimePreview.sessionId,
        });
      }
      if (action === "capture") {
        return this.deps.runtimePreview.capture(a.imageSize || 512);
      }
      if (action === "input") {
        return this.deps.runtimePreview.input(a);
      }
      if (["inspect", "assert"].includes(action)) {
        const value = await this.deps.runtimePreview.evaluate(a);
        if (action === "assert") {
          check(value.passed, "ASSERTION_FAILED", "One or more runtime assertions failed", value);
        }
        return this.deps.results.bounded(value, a);
      }
      check(["start", "refresh"].includes(action), "INVALID_ARGUMENT", "Unknown preview action");
      if (a.asset) {
        const info = await this.deps.asset(a.asset);
        check(info.url.endsWith(".scene"), "TYPE_MISMATCH", "Expected scene");
        if (info.uuid !== s.asset) {
          await this.deps.switchGuard(a.dirtyPolicy);
          await this.deps.scene("open-scene", info.uuid);
        }
      }
      check(
        !String(await this.deps.scene("query-scene-mode")).includes("prefab"),
        "WRONG_EDIT_MODE",
        "Open a scene before preview",
      );
      await this.deps.save();
      await this.deps.waitCompile();
      try {
        await this.deps.req("preview", "generate-settings", { type: "browser" });
      } catch (value) {
        const error = caught(value);
        error.details = { ...error.details, stage: "generate-settings", nativeStack: error.stack };
        throw error;
      }
      const scene = await this.deps.scene("query-current-scene");
      const value =
        action === "refresh"
          ? await this.deps.runtimePreview.refresh(requiredText(scene))
          : await this.deps.runtimePreview.start(
              await this.deps.req<string>("preview", "query-preview-url"),
              requiredText(scene),
            );
      return { ...value, launched: true, gameplayVerified: false };
    }
    if (mode === "external") {
      if (action === "status") {
        return {
          mode,
          url: await this.deps.req("preview", "query-preview-url"),
          connections: await this.deps.req("preview", "query-connect-num"),
          ownedByMcp: false,
          stopSupported: false,
          gameplayVerified: false,
        };
      }
      check(
        ["start", "refresh"].includes(action),
        "UNSUPPORTED_CAPABILITY",
        "External browser processes are not owned by MCP; use browser mode for stop/logs/assertions",
      );
      if (a.asset) {
        const info = await this.deps.asset(a.asset);
        check(info.url.endsWith(".scene"), "TYPE_MISMATCH", "Expected scene asset");
        if (info.uuid !== s.asset) {
          await this.deps.switchGuard(a.dirtyPolicy);
          await this.deps.scene("open-scene", info.uuid);
        }
      }
      check(
        !String(await this.deps.scene("query-scene-mode")).includes("prefab"),
        "WRONG_EDIT_MODE",
        "Open a scene to run preview",
      );
      await this.deps.save();
      await this.deps.waitCompile();
      if (a.action === "refresh") {
        await this.deps.req("preview", "reload-terminal");
      } else {
        await this.deps.req(
          "preview",
          "preview-scene-in-browser",
          await this.deps.scene("query-current-scene"),
        );
      }
      return {
        mode,
        ownedByMcp: false,
        stopSupported: false,
        launched: true,
        url: await this.deps.req("preview", "query-preview-url"),
        gameplayVerified: false,
        saved: true,
      };
    }
    if (action === "status") {
      return { mode, stopSupported: true, gameplayVerified: false };
    }
    check(
      ["start", "refresh", "stop"].includes(action),
      "UNSUPPORTED_CAPABILITY",
      "Runtime inspection is available in managed browser mode",
    );
    if (action === "stop") {
      check(
        (await this.deps.scene("editor-preview-set-play", false)) !== false,
        "PREVIEW_STOP_FAILED",
        "Creator rejected editor preview stop",
      );
      return { stopped: true, mode, gameplayVerified: false };
    }
    if (a.asset) {
      const info = await this.deps.asset(a.asset);
      check(info.url.endsWith(".scene"), "TYPE_MISMATCH", "Expected scene");
      if (info.uuid !== s.asset) {
        await this.deps.switchGuard(a.dirtyPolicy);
        await this.deps.scene("open-scene", info.uuid);
      }
    }
    check(
      !String(await this.deps.scene("query-scene-mode")).includes("prefab"),
      "WRONG_EDIT_MODE",
      "Open a scene before preview",
    );
    await this.deps.save();
    await this.deps.waitCompile();
    if (action === "refresh") {
      await this.deps.scene("editor-preview-set-play", false);
    }
    check(
      (await this.deps.scene("editor-preview-set-play", true)) !== false,
      "PREVIEW_START_FAILED",
      "Creator rejected editor preview",
    );
    return { launched: true, mode, stopSupported: true, gameplayVerified: false };
  }
}
