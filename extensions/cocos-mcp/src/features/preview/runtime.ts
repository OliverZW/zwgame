import type * as Engine from "cc";
import * as crypto from "node:crypto";
import * as os from "node:os";
import { check, errorData, Fault, record, text } from "../../shared/errors";
import type { Data, Mutation } from "../../shared/types";
import type { PreviewArgs } from "./requests";
import type { RuntimeCheck } from "./types";
interface NativeImage {
  getSize(): {
    width: number;
    height: number;
  };
  resize(options: { width: number; height: number }): NativeImage;
  toPNG(): Buffer;
}
interface WebContents {
  executeJavaScript(source: string, userGesture: boolean): Promise<unknown>;
  setWindowOpenHandler?(
    handler: () => {
      action: "deny";
    },
  ): void;
  on(event: string, handler: (...args: unknown[]) => void): void;
  getURL(): string;
  insertText(text: string): Promise<void>;
  sendInputEvent(input: Data): void;
  capturePage(): Promise<NativeImage>;
}
interface ManagedWindow {
  isDestroyed(): boolean;
  destroy(): void;
  loadURL(url: string): Promise<void>;
  webContents: WebContents;
  on(event: "closed", handler: () => void): void;
  getContentBounds(): {
    width: number;
    height: number;
  };
}
interface RuntimeArgs extends PreviewArgs {
  scene?: string;
}
declare global {
  var System:
    | {
        import(name: "cc"): Promise<typeof Engine>;
      }
    | undefined;
}
// This function is serialized into the isolated preview. Keep all dependencies inside it.
export async function runtimeOperation(a: RuntimeArgs): Promise<Data> {
  const deadline = Date.now() + 20000;
  if (a.action === "snapshot" && !globalThis.System) {
    return { ready: false, engineReady: false, scene: null, stage: "module-loader" };
  }
  while (!globalThis.System && Date.now() < deadline) {
    await new Promise<void>((r) => setTimeout(r, 100));
  }
  if (!globalThis.System) {
    throw new Error("PREVIEW_NOT_READY: engine module loader unavailable");
  }
  const cc = await globalThis.System.import("cc");
  if (a.action === "snapshot") {
    const scene = cc.director.getScene();
    if (!cc.game.inited || !scene) {
      return {
        ready: false,
        engineReady: cc.game.inited,
        scene: scene?.uuid || null,
        stage: !cc.game.inited ? "engine" : "scene",
      };
    }
  }
  while (!cc.game.inited && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
  if (!cc.game.inited) {
    const error =
      typeof document !== "undefined"
        ? document.querySelector("#error .error-main")?.textContent
        : null;
    throw new Error(
      "PREVIEW_ENGINE_NOT_READY: " + (error || "game initialization did not complete"),
    );
  }
  while (a.action !== "loadScene" && !cc.director.getScene() && Date.now() < deadline) {
    await new Promise<void>((r) => setTimeout(r, 100));
  }
  let scene = cc.director.getScene();
  if (a.action === "loadScene") {
    // The native preview bootstrap loads the scene selected in the page URL.
    // Let that finish before considering an explicit fallback load.
    while ((!scene || scene.uuid !== a.scene) && Date.now() < deadline) {
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
      scene = cc.director.getScene();
    }
    // Only the native bootstrap owns scene loading. Starting a second loader
    // here can race its asynchronous launch and overwrite the requested scene.
    if (!scene || scene.uuid !== a.scene) {
      throw new Error("PREVIEW_SCENE_MISMATCH: native preview did not load the requested scene");
    }
    return { ready: true, scene: scene.uuid, sceneVerified: scene.uuid === a.scene };
  }
  if (!scene) {
    throw new Error("PREVIEW_NOT_READY: runtime scene unavailable");
  }
  const walk = (node: Engine.Node, visit: (n: Engine.Node) => void): void => {
    visit(node);
    for (const child of node.children) {
      walk(child, visit);
    }
  };
  const plain = (value: unknown, depth = 0, seen = new Set<object>()): unknown => {
    if (value === undefined) {
      return null;
    }
    if (value === null || typeof value !== "object") {
      return typeof value === "function" ? "[function]" : value;
    }
    if (value instanceof cc.Node || value instanceof cc.Component || value instanceof cc.Asset) {
      return {
        uuid: value instanceof cc.Asset ? value._uuid : value.uuid,
        type: cc.js.getClassName(value),
      };
    }
    if (depth >= 8 || seen.has(value)) {
      return "[truncated]";
    }
    seen.add(value);
    const result: unknown = Array.isArray(value)
      ? (value as unknown[]).slice(0, 100).map((x) => plain(x, depth + 1, seen))
      : Object.fromEntries(
          Object.keys(value)
            .slice(0, 100)
            .map((k) => [k, plain((value as Data)[k], depth + 1, seen)]),
        );
    seen.delete(value);
    return result;
  };
  const inspect = (
    query: Partial<RuntimeCheck>,
  ): {
    exists: boolean;
    value: unknown;
  } => {
    let node: Engine.Node | undefined;
    walk(scene!, (candidate) => {
      if (candidate.uuid === query.node) {
        node = candidate;
      }
    });
    if (!node) {
      return { exists: false, value: null };
    }
    let value: unknown = query.component
      ? node.components.filter((c) => cc.js.getClassName(c) === query.component)[
          query.componentIndex || 0
        ]
      : node;
    if (!value) {
      return { exists: false, value: null };
    }
    for (const part of (query.path || "").split(".").filter(Boolean)) {
      if (["__proto__", "prototype", "constructor"].includes(part)) {
        throw new Error("INVALID_PATH: invalid runtime property");
      }
      if (value == null || typeof value !== "object" || !(part in value)) {
        return { exists: false, value: null };
      }
      value = (value as Data)[part];
    }
    return { exists: true, value: plain(value) };
  };
  if (a.action === "inspect") {
    return { scene: scene.uuid, ...inspect(a) };
  }
  if (a.action === "assert") {
    const sorted = (value: unknown): unknown =>
      value && typeof value === "object"
        ? Array.isArray(value)
          ? value.map(sorted)
          : Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((k) => [k, sorted((value as Data)[k])]),
            )
        : value;
    const assertions = (a.checks || []).map((query) => {
      const actual = inspect(query),
        passed =
          (query.exists === undefined || actual.exists === query.exists) &&
          (!Object.hasOwn(query, "equals") ||
            (actual.exists &&
              JSON.stringify(sorted(actual.value)) === JSON.stringify(sorted(query.equals))));
      return { check: query, actual, passed };
    });
    return {
      scene: scene.uuid,
      assertions,
      passed: assertions.every((x) => x.passed),
      gameplayVerified: assertions.length > 0 && assertions.every((x) => x.passed),
      verificationScope: "provided-assertions-only",
    };
  }
  const items: Data[] = [];
  walk(scene, (node) => {
    if (items.length < 500) {
      items.push({
        uuid: node.uuid,
        name: node.name,
        parent: node.parent?.uuid || null,
        active: node.active,
        components: node.components.map((c) => ({ uuid: c.uuid, type: cc.js.getClassName(c) })),
      });
    }
  });
  return {
    ready: true,
    scene: scene.uuid,
    items,
    truncated: items.length >= 500,
    gameplayVerified: false,
  };
}
export class RuntimePreview {
  private window: ManagedWindow | null = null;
  logs: Data[] = [];
  sessionId: string | null = null;
  private origin: string | null = null;
  private ready = false;
  private scene: string | null = null;
  private requestedScene: string | null = null;
  private lastError: ReturnType<typeof errorData> | null = null;
  private log(value: Data): void {
    this.logs.push({ time: new Date().toISOString(), sessionId: this.sessionId, ...value });
    if (this.logs.length > 500) {
      this.logs.shift();
    }
  }
  status(): Mutation {
    return {
      running: !!this.window && !this.window.isDestroyed(),
      ready: this.ready,
      scene: this.scene,
      requestedScene: this.requestedScene,
      sessionId: this.sessionId,
      ownedByMcp: true,
      stopSupported: true,
      gameplayVerified: false,
      stateObserved: false,
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }
  async snapshot(): Promise<Mutation> {
    const win = this.window;
    if (!win || win.isDestroyed()) {
      return { ...this.status(), stateObserved: true };
    }
    try {
      const value = await this.evaluate({ action: "snapshot" }, 3000);
      if (this.window !== win) {
        return { ...this.status(), stage: "session-changed", stateObserved: false };
      }
      this.ready =
        value.ready === true && (!this.requestedScene || value.scene === this.requestedScene);
      this.scene = typeof value.scene === "string" ? value.scene : null;
      if (this.ready) this.lastError = null;
      if (value.ready === true && !this.ready) {
        this.lastError = errorData(
          new Fault("PREVIEW_SCENE_MISMATCH", "Preview is running a different scene", {
            expected: this.requestedScene,
            actual: this.scene,
          }),
        );
      }
      return {
        ...value,
        ...this.status(),
        ...(value.ready === true && !this.ready ? { stage: "scene-mismatch" } : {}),
        stateObserved: true,
      };
    } catch (error) {
      if (this.window !== win) {
        return { ...this.status(), stage: "session-changed", stateObserved: false };
      }
      this.ready = false;
      this.lastError = errorData(error);
      return { ...this.status(), stage: "unavailable", stateObserved: false };
    }
  }
  async evaluate(args: RuntimeArgs, timeoutMs = 25000): Promise<Data> {
    const win = this.window;
    check(win && !win.isDestroyed(), "PREVIEW_NOT_RUNNING", "Start managed browser preview first");
    let timer: NodeJS.Timeout | undefined;
    try {
      return record(
        await Promise.race([
          win!.webContents.executeJavaScript(
            "(" + runtimeOperation.toString() + ")(" + JSON.stringify(args) + ")",
            false,
          ),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Fault(
                    "PREVIEW_PENDING",
                    "Preview operation did not finish; query status before repeating a state-changing action",
                    { sessionId: this.sessionId },
                  ),
                ),
              timeoutMs,
            );
          }),
        ]),
      );
    } finally {
      clearTimeout(timer);
    }
  }
  async start(url: string, scene: string): Promise<Mutation> {
    const parsed = new URL(url),
      local = new Set([
        "localhost",
        "127.0.0.1",
        "[::1]",
        ...Object.values(os.networkInterfaces())
          .flat()
          .filter((x): x is os.NetworkInterfaceInfo => !!x)
          .map((x) => x.address),
      ]);
    check(
      parsed.protocol === "http:" &&
        local.has(parsed.hostname) &&
        !parsed.username &&
        !parsed.password,
      "INVALID_PREVIEW_URL",
      "Managed preview only opens local Creator service",
    );
    parsed.hostname = "127.0.0.1";
    parsed.searchParams.set("autoReload", "false");
    parsed.searchParams.set("scene", scene);
    this.stop();
    this.requestedScene = scene;
    this.sessionId = crypto.randomUUID();
    this.origin = parsed.origin;
    this.logs = [];
    this.lastError = null;
    const electron = require("electron") as {
      BrowserWindow: new (options: Data) => ManagedWindow;
    };
    const win = (this.window = new electron.BrowserWindow({
      title: "Cocos MCP Preview",
      width: 1280,
      height: 720,
      show: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
        partition: "cocos-mcp-" + this.sessionId,
      },
    }));
    win.webContents.setWindowOpenHandler?.(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (...args) => {
      try {
        if (new URL(String(args[1])).origin === this.origin) {
          return;
        }
      } catch {}
      const event = record(args[0]);
      if (typeof event.preventDefault === "function") {
        event.preventDefault();
      }
    });
    win.webContents.on("console-message", (...args) => {
      if (this.window !== win) return;
      const event = record(args[0]),
        details =
          event.details && typeof event.details === "object"
            ? record(event.details)
            : args[1] && typeof args[1] === "object"
              ? record(args[1])
              : { level: args[1], message: args[2], lineNumber: args[3], sourceId: args[4] };
      this.log({
        kind: "console",
        level: details.level,
        message: String(details.message || "").slice(0, 8000),
        line: details.lineNumber,
        source: details.sourceId,
      });
    });
    win.webContents.on("render-process-gone", (...args) => {
      if (this.window !== win) return;
      this.ready = false;
      this.log({ kind: "renderer-exit", reason: record(args[1]).reason });
    });
    win.webContents.on("did-fail-load", (...args) => {
      if (this.window !== win) return;
      if (args[1] !== -3) {
        this.log({ kind: "load-error", code: args[1], message: args[2] });
      }
    });
    win.on("closed", () => {
      if (this.window === win) {
        this.window = null;
        this.ready = false;
        this.scene = null;
        this.requestedScene = null;
      }
    });
    win.webContents.on("dom-ready", () => {
      void win.webContents
        .executeJavaScript(
          `window.addEventListener("unhandledrejection", event => console.error("MCP preview rejection:", String(event.reason?.stack || event.reason)));
         window.addEventListener("error", event => console.error("MCP preview error:", event.message));`,
          false,
        )
        .catch(() => {});
    });
    let loaded: Data;
    let loadTimer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        win.loadURL(parsed.href),
        new Promise<never>((_, reject) => {
          loadTimer = setTimeout(
            () =>
              reject(
                new Fault("PREVIEW_LOAD_TIMEOUT", "Preview page did not finish loading", {
                  sessionId: this.sessionId,
                }),
              ),
            25000,
          );
        }),
      ]);
      clearTimeout(loadTimer);
      check(
        this.window === win && !win.isDestroyed(),
        "PREVIEW_SESSION_CHANGED",
        "Preview was stopped or replaced while loading",
      );
      loaded = await this.evaluate({ action: "loadScene", scene });
      check(
        this.window === win && !win.isDestroyed(),
        "PREVIEW_SESSION_CHANGED",
        "Preview was stopped or replaced during scene initialization",
      );
    } catch (error) {
      if (this.window === win) this.lastError = errorData(error);
      throw error;
    } finally {
      clearTimeout(loadTimer);
    }
    this.ready = loaded.ready === true && loaded.sceneVerified === true;
    this.scene = typeof loaded.scene === "string" ? loaded.scene : null;
    if (!this.ready) {
      const error = new Fault(
        "PREVIEW_SCENE_MISMATCH",
        "Managed preview did not load requested scene",
        loaded,
      );
      this.lastError = errorData(error);
      throw error;
    }
    return { ...this.status(), ...loaded, url: parsed.href, mode: "browser" };
  }
  stop(): Mutation {
    const win = this.window;
    this.window = null;
    this.ready = false;
    this.scene = null;
    this.requestedScene = null;
    this.lastError = null;
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
    return {
      stopped: true,
      ownedByMcp: true,
      externalBrowserStopped: false,
      sessionId: this.sessionId,
    };
  }
  async refresh(scene: string): Promise<Mutation> {
    check(
      this.window && !this.window.isDestroyed(),
      "PREVIEW_NOT_RUNNING",
      "Start managed preview first",
    );
    return this.start(this.window.webContents.getURL(), scene);
  }
  async input(a: PreviewArgs): Promise<Mutation> {
    check(
      this.window && !this.window.isDestroyed(),
      "PREVIEW_NOT_RUNNING",
      "Start managed preview first",
    );
    const input = a.input;
    check(input, "MISSING_ARGUMENT", "input required");
    const web = this.window.webContents;
    if (input.type === "text") {
      await web.insertText(typeof input.text === "string" ? input.text : "");
    } else if (input.type === "key") {
      web.sendInputEvent({ type: "keyDown", keyCode: text(input.key) });
      web.sendInputEvent({ type: "keyUp", keyCode: text(input.key) });
    } else {
      const { width, height } = this.window.getContentBounds(),
        x = Number(input.x),
        y = Number(input.y);
      check(
        Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < width && y < height,
        "OUT_OF_RANGE",
        "Click coordinates must be inside preview",
      );
      web.sendInputEvent({ type: "mouseMove", x, y });
      web.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
      web.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
    }
    return { delivered: true, sessionId: this.sessionId, gameplayVerified: false };
  }
  async capture(size = 512): Promise<Mutation> {
    check(
      this.window && !this.window.isDestroyed(),
      "PREVIEW_NOT_RUNNING",
      "Start managed preview first",
    );
    const original = await this.window.webContents.capturePage(),
      d = original.getSize(),
      scale = Math.min(1, size / Math.max(d.width, d.height)),
      image = original.resize({
        width: Math.max(1, Math.round(d.width * scale)),
        height: Math.max(1, Math.round(d.height * scale)),
      });
    return {
      sessionId: this.sessionId,
      width: image.getSize().width,
      height: image.getSize().height,
      _image: { type: "image", mimeType: "image/png", data: image.toPNG().toString("base64") },
      gameplayVerified: false,
    };
  }
}
