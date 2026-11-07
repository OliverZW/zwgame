import assert from "node:assert/strict";
import { test } from "node:test";
import { encode, plain } from "../src/features/nodes/properties-codec";
import { NodeEdits, type NodeEditsDependencies } from "../src/features/nodes/edits";
import { NodeBatch, type NodeBatchDependencies } from "../src/features/nodes/batch";
import { EditorGateway } from "../src/editor/gateway";
import { OperationCoordinator } from "../src/editor/adapter";
import type { EditorApi } from "../src/types/editor";
import { Results } from "../src/shared/results";
import { put } from "../src/features/animations/engine";
import { runtimeOperation, RuntimePreview } from "../src/features/preview/runtime";
import { RealCurve, QuatCurve, ObjectCurve, animation } from "./fixtures/engine";
import { BrowserWindow } from "./fixtures/electron";
import { Clients } from "../src/mcp/clients";
import { view } from "../src/panel/state";
import type { PanelStatus } from "../src/editor/lifecycle";
import {
  historyCheckpoint,
  finishHistoryCheckpoint,
  saveEditingTarget,
} from "../src/scene/history";
import { Documents, type DocumentsDependencies } from "../src/features/scenes/documents";

test("D03 rejects malformed structured values without modifying the template", () => {
  const template = { type: "cc.Vec3", value: { x: 1, y: 2, z: 3 } };
  for (const value of [
    "invalid",
    1,
    null,
    [],
    { x: NaN },
    { x: "bad" },
    { uuid: "not-a-vector" },
  ]) {
    assert.throws(() => encode(template, value));
    assert.deepEqual(template.value, { x: 1, y: 2, z: 3 });
  }
  assert.deepEqual(plain(encode(template, { y: 5 })), { x: 1, y: 5, z: 3 });
  assert.deepEqual(
    plain(encode({ type: "cc.Vec3", value: {} }, { x: 1, y: 2, z: 3 })),
    template.value,
  );
  assert.throws(() => encode({ type: "Custom", value: { field: 1 } }, "bad"));
  assert.throws(() =>
    encode({ type: "Custom", value: { child: { enabled: true } } }, { child: { enabled: "bad" } }),
  );
});

test("D06 native history restoration removes deferred no-op commands", () => {
  const globals = globalThis as unknown as { cce?: unknown };
  const previous = globals.cce;
  const undo = {
    _commandArray: ["saved"],
    _index: 0,
    _lastSavedCommand: "saved",
    _autoCommands: [] as unknown[],
    _manualCommands: [] as unknown[],
  };
  globals.cce = {
    Scene: { rootNode: { uuid: "root" } },
    SceneFacadeManager: { getCurrentFacade: () => ({ _undoMgr: undo }) },
  };
  try {
    const checkpoint = historyCheckpoint();
    undo._commandArray.push("no-op");
    undo._index++;
    undo._autoCommands.push("deferred");
    finishHistoryCheckpoint(checkpoint, true);
    assert.deepEqual(undo._commandArray, ["saved"]);
    assert.equal(undo._index, 0);
    assert.deepEqual(undo._autoCommands, []);
    assert.equal(undo._lastSavedCommand, "saved");
  } finally {
    globals.cce = previous;
  }
});

test("D06 skips identical values and preserves clean or dirty history on an empty batch", async () => {
  let writes = 0;
  const edits = new NodeEdits({
    resolveReference: async (v: string) => v,
    resolveValues: async (v: unknown) => v,
    propertyTarget: async () => ({
      node: "node",
      path: "position",
      dump: { type: "cc.Vec3", value: { x: 0, y: 0, z: 0 } },
    }),
    scene: async () => {
      writes++;
      return true;
    },
  } as unknown as NodeEditsDependencies);
  await edits.setOne({ uuid: "node", path: "position", value: { x: 0, y: 0, z: 0 } });
  assert.equal(writes, 0);
  for (const initiallyDirty of [false, true]) {
    let dirty = initiallyDirty,
      restored = false,
      saved = false;
    const batch = new NodeBatch({
      scene: async (method: string) => {
        if (method === "query-current-scene") return "scene";
        if (method === "query-scene-json") return { value: 1 };
        if (method === "begin-recording") return "record";
        if (method === "end-recording") dirty = true;
      },
      db: async () => ({ uuid: "scene" }),
      script: async (method: string, _id: string, restore: boolean) => {
        if (method === "flatten") return [{ uuid: "node" }];
        if (method === "historyCheckpoint") return "checkpoint";
        if (method === "finishHistoryCheckpoint") {
          restored = restore;
          if (restore) dirty = initiallyDirty;
        }
      },
      save: async () => {
        saved = true;
      },
      componentEdit: async () => ({ modified: 0 }),
    } as unknown as NodeBatchDependencies);
    const result = await batch.batch([
      { tool: "edit_components", args: { edits: [{ action: "reset", uuid: "component" }] } },
    ]);
    assert.equal(result.noOp, true);
    assert.equal(saved, false);
    assert.equal(restored, true);
    assert.equal(dirty, initiallyDirty);
  }
});

test("D07 reuses automatic tree components, but explicit duplicate addition has a useful error", async () => {
  const components = [
    { type: "cc.UITransform", value: { uuid: { type: "String", value: "transform" } } },
  ];
  const created: string[] = [];
  const edits = new NodeEdits({
    resolveReference: async (v: string) => v,
    waitCompile: async () => {},
    components: async () => ["cc.UITransform", "cc.Label"].map((name) => ({ name, cid: name })),
    locate: async () => ({ node: "node", componentIndex: -1 }),
    script: async () => [{ uuid: "canvas" }],
    scene: async (method: string, args: { component?: string }) => {
      if (method === "create-node") return "node";
      if (method === "query-node") return { __comps__: [...components] };
      if (method === "create-component" && args.component === "cc.Label") {
        created.push(args.component);
        components.push({ type: "cc.Label", value: { uuid: { type: "String", value: "label" } } });
      }
    },
  } as unknown as NodeEditsDependencies);
  const ids: Record<string, string> = {},
    pending: Array<{ uuid: string; path: string; value?: unknown }> = [];
  await edits.createTree(
    {
      name: "UI",
      components: [
        {
          type: "cc.UITransform",
          id: "transform",
          properties: { contentSize: { width: 100, height: 50 } },
        },
        { type: "cc.Label", id: "label", properties: { string: "QA" } },
      ],
    },
    "canvas",
    ids,
    pending,
  );
  assert.deepEqual(created, ["cc.Label"]);
  assert.deepEqual(ids, { transform: "transform", label: "label" });
  assert.equal(pending.length, 2);
  await assert.rejects(
    edits.componentEdit({ action: "add", node: "node", type: "cc.UITransform" }, {}, []),
    { code: "COMPONENT_EXISTS" },
  );
});

test("D07 tree reuse does not merge two explicitly declared repeatable components", async () => {
  const components: Array<{ type: string; value: { uuid: { type: string; value: string } } }> = [];
  const edits = new NodeEdits({
    resolveReference: async (value: string) => value,
    waitCompile: async () => {},
    components: async () => [{ name: "cc.AudioSource", cid: "cc.AudioSource" }],
    locate: async () => ({}),
    scene: async (method: string) => {
      if (method === "create-node") return "node";
      if (method === "query-node") return { __comps__: [...components] };
      if (method === "create-component")
        components.push({
          type: "cc.AudioSource",
          value: { uuid: { type: "String", value: "audio-" + components.length } },
        });
    },
  } as unknown as NodeEditsDependencies);
  const ids: Record<string, string> = {};
  await edits.createTree(
    {
      name: "audio",
      components: [
        { type: "cc.AudioSource", id: "first" },
        { type: "cc.AudioSource", id: "second" },
      ],
    },
    "root",
    ids,
    [],
  );
  assert.equal(components.length, 2);
  assert.notEqual(ids.first, ids.second);
});

test("D04 real and quaternion keys use public parameter APIs with no keyframe constructors", async () => {
  const track = {} as Parameters<typeof put>[2];
  const real = new RealCurve();
  await put(
    real as unknown as Parameters<typeof put>[0],
    { time: 0.5, value: 4, interpolation: "cubic", leftTangent: 2 },
    track,
    1,
  );
  assert.equal(real.values.length, 1);
  assert.equal((real.values[0].value as { value: number }).value, 4);
  const quat = new QuatCurve();
  await put(
    quat as unknown as Parameters<typeof put>[0],
    { time: 0, value: { x: 0, y: 0, z: 0, w: 1 }, interpolation: "slerp" },
    track,
    1,
  );
  assert.equal(quat.values.length, 1);
  const color = new animation.ColorTrack();
  await assert.rejects(
    put(
      real as unknown as Parameters<typeof put>[0],
      { time: 0, value: 300 },
      color as Parameters<typeof put>[2],
      1,
    ),
    { code: "OUT_OF_RANGE" },
  );
});

test("D05 native timeout finishes the job, exposes recovery, and fences work until native settlement", async () => {
  let finish!: (value: unknown) => void,
    requests = 0;
  const gateway = new EditorGateway(
    {
      Message: {
        request: () => {
          requests++;
          return new Promise((resolve) => {
            finish = resolve;
          });
        },
      },
    } as unknown as EditorApi,
    10,
  );
  const coordinator = new OperationCoordinator({
    results: new Results(),
    recovery: () => gateway.recovery(),
    state: async () => ({
      ready: true,
      stable: true,
      revision: "r",
      context: "c",
      rows: [],
      asset: "scene",
      dirty: false,
      mode: "general",
    }),
    run: async () => {
      await gateway.scene("save-scene");
      return { saved: true };
    },
    waitAssets: async () => {},
    diagnostic: () => {},
    dispose: () => {},
  });
  await assert.rejects(coordinator.execute("manage_prefab", { action: "save" }, "stalled"), {
    code: "EDITOR_REQUEST_TIMEOUT",
  });
  const job = await coordinator.execute("edit_history", {
    action: "status",
    operationId: "stalled",
  });
  assert.equal(job.status, "failed");
  const status = await coordinator.execute("editor_status", {});
  assert.equal(status.reason, "EDITOR_RECOVERY_REQUIRED");
  await assert.rejects(coordinator.execute("manage_prefab", { action: "save" }), {
    code: "EDITOR_RECOVERY_REQUIRED",
  });
  assert.equal(requests, 1);
  finish(true);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(gateway.recovery(), null);
});

test("D05 saves the active Prefab through its native existing-target facade", async () => {
  const globals = globalThis as unknown as { cce?: unknown };
  const previous = globals.cce;
  const saved: boolean[] = [];
  const facade = {
    saveScene: async (asNew: boolean) => {
      saved.push(asNew);
    },
    querySceneDirty: async () => false,
    queryCurrentSceneUuid: () => "prefab",
  };
  globals.cce = {
    SceneFacadeManager: {
      getCurrentFacade: () => facade,
    },
  };
  try {
    const documents = new Documents({
      scene: async (method: string) => {
        if (method === "query-current-scene") return "prefab";
        if (method === "query-scene-mode") return "prefab";
        if (method === "query-dirty") return false;
        throw new Error("Unexpected panel message: " + method);
      },
      db: async () => ({ uuid: "prefab" }),
      script: async (method: string, expectedAsset: string) => {
        assert.equal(method, "saveEditingTarget");
        assert.equal(expectedAsset, "prefab");
        return saveEditingTarget(expectedAsset);
      },
      waitAssets: async () => {},
      persistence: null,
    } as unknown as DocumentsDependencies);
    await documents.save();
    assert.deepEqual(saved, [false]);
  } finally {
    globals.cce = previous;
  }
});

test("D02 status is prompt while engine is not ready; URL selects the scene before native bootstrap", async () => {
  const engine = { game: { inited: false }, director: { getScene: () => null } };
  globalThis.System = { import: async () => engine } as unknown as typeof System;
  const initial = await runtimeOperation({ action: "snapshot" });
  assert.equal(initial.ready, false);
  assert.equal(initial.stage, "engine");
  const scene = {
    uuid: "requested",
    name: "QA",
    children: [],
    components: [],
    parent: null,
    active: true,
  };
  Object.assign(engine, {
    game: { inited: true },
    director: { getScene: () => scene },
    js: { getClassName: () => "cc.Node" },
  });
  const preview = new RuntimePreview();
  const started = await preview.start("http://127.0.0.1:7456/", "requested");
  assert.equal(started.ready, true);
  assert.equal(new URL(BrowserWindow.latest.url).searchParams.get("scene"), "requested");
  assert.equal(
    (BrowserWindow.latest.options.webPreferences as { backgroundThrottling: boolean })
      .backgroundThrottling,
    false,
  );
  Object.assign(engine, { director: { getScene: () => ({ ...scene, uuid: "wrong" }) } });
  const mismatch = await preview.snapshot();
  assert.equal(mismatch.ready, false);
  assert.equal(mismatch.stage, "scene-mismatch");
  Object.assign(engine, { game: { inited: false } });
  assert.equal((await preview.snapshot()).ready, false);
  preview.stop();
  globalThis.System = undefined;
});

test("D08 retains independent sessions and exposes distinguishable identity", () => {
  let now = 0;
  const clients = new Clients(
    () => {},
    () => now,
  );
  for (const [id, processId] of [
    ["first", 10],
    ["second", 20],
  ] as const)
    clients.touch({ id, name: "codex", processId }, "stdio");
  clients.touch({ id: "first", name: "codex", processId: 10 }, "stdio");
  assert.equal(clients.list().length, 2);
  assert.deepEqual(
    clients.list().map((c) => c.processId),
    [10, 20],
  );
  const state = view({ phase: "running", running: true, clients: clients.list() } as PanelStatus);
  assert.equal(state.connection, "已连接 2 个会话");
  assert.notEqual(state.clients[0].label, state.clients[1].label);
  assert.match(state.clients[0].detail, /PID 10/);
  assert.match(state.clients[0].detail, /心跳/);
  now = 25001;
  clients.prune();
  assert.equal(clients.list().length, 0);
});
