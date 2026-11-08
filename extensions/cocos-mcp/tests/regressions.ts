import assert from "node:assert/strict";
import { test } from "node:test";
import { encode, plain } from "../src/features/nodes/properties-codec";
import { NodeEdits, type NodeEditsDependencies } from "../src/features/nodes/edits";
import { NodeBatch, type NodeBatchDependencies } from "../src/features/nodes/batch";
import { EditorGateway } from "../src/editor/gateway";
import { OperationCoordinator } from "../src/editor/adapter";
import type { EditorApi } from "../src/types/editor";
import { Results } from "../src/shared/results";
import { put, normalizeCurve } from "../src/features/animations/engine";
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
import { sceneMethod } from "../src/shared/scene-result";
import { Fault } from "../src/shared/errors";
import {
  createData,
  decode as decodeTerrain,
  encode as encodeTerrain,
  change as changeTerrain,
} from "../src/features/terrain/data";
import { verifyImportedTerrain } from "../src/features/terrain/service";
import { Prefabs, type PrefabsDependencies } from "../src/features/prefabs/service";
import type { State } from "../src/editor/types";

test("D05 live Prefab changes are saved even when native scene JSON stays cached", async () => {
  const children: string[] = [];
  let saves = 0,
    restored = false;
  const deps = {
    scene: async (method: string) => {
      if (method === "query-current-scene") return "prefab";
      if (method === "query-scene-mode") return "prefab";
      if (method === "query-scene-json") return { cached: true };
      if (method === "begin-recording") return "record";
    },
    db: async () => ({ uuid: "prefab" }),
    script: async (method: string, _id: string, restore: boolean) => {
      if (method === "flatten") return [{ uuid: "root" }];
      if (method === "editingContent") return { children: [...children] };
      if (method === "historyCheckpoint") return "checkpoint";
      if (method === "finishHistoryCheckpoint") restored = restore;
    },
    nodeEdit: async () => {
      children.push("new-child");
      deps.batchMetrics!.targets.add("new-child");
      return { uuid: "new-child" };
    },
    save: async () => {
      saves++;
      assert.deepEqual(children, ["new-child"]);
    },
    batchMetrics: undefined as NodeBatchDependencies["batchMetrics"],
  } as unknown as NodeBatchDependencies;
  const result = await new NodeBatch(deps).batch([
    { tool: "edit_nodes", args: { action: "create", tree: { name: "New" } } },
  ]);
  assert.equal(result.contentChanged, true);
  assert.equal(result.saved, true);
  assert.equal(result.modified, 1);
  assert.equal(saves, 1);
  assert.equal(restored, false);
});

test("D05 creation resolves source parent references and rejects a missing edit root", async () => {
  const located: string[] = [];
  let parent: unknown;
  const deps = {
    resolveReference: async (id: string) => (id === "mcp-ref:parent" ? "root" : id),
    locate: async (id: string) => {
      located.push(id);
      return {};
    },
    script: async () => [{ uuid: "root" }],
    scene: async (method: string, args: { parent: string }) => {
      assert.equal(method, "create-node");
      parent = args.parent;
      return "child";
    },
  } as unknown as NodeEditsDependencies;
  await new NodeEdits(deps).createTree({ name: "Child" }, "mcp-ref:parent", {}, []);
  assert.equal(parent, "root");
  assert.deepEqual(located, ["root", "child"]);
  located.length = 0;
  await new NodeEdits(deps).createTree({ name: "DefaultChild" }, undefined, {}, []);
  assert.equal(parent, "root");
  assert.deepEqual(located, ["root", "child"]);
  deps.script = async () => [] as never;
  await assert.rejects(new NodeEdits(deps).createTree({ name: "Bad" }, undefined, {}, []), {
    code: "EDITOR_NOT_READY",
  });
});

test("D05 source edit verifies disk changes, restores target on failure and does not save no-ops", async () => {
  for (const scenario of ["saved", "unchanged-disk", "no-op"]) {
    let active = "original",
      reads = 0,
      refs = 0;
    const saved = new Set<string>();
    const deps = {
      asset: async (id: string) => ({ uuid: id, url: "db://assets/Source.prefab" }),
      switchGuard: async () => {},
      scene: async (method: string, id: string) => {
        if (method === "query-current-scene") return active;
        if (method === "query-scene-mode") return active === "source" ? "prefab" : "general";
        if (method === "open-scene") {
          active = id;
          return true;
        }
      },
      assetFileSnapshot: async () => ({
        uuid: "source",
        hash: ++reads > 1 && scenario === "saved" ? "new" : "old",
      }),
      batch: async () => ({
        modified: scenario === "no-op" ? 0 : 1,
        contentChanged: scenario !== "no-op",
        saved: scenario !== "no-op",
        noOp: scenario === "no-op",
      }),
      sourceReferences: async (value: unknown) => {
        refs++;
        return value;
      },
      persistence: { saved, deleted: new Set(), deletedFiles: [] },
    } as unknown as PrefabsDependencies;
    const task = new Prefabs(deps).managePrefab(
      {
        action: "edit",
        asset: "source",
        operations: [{ tool: "edit_nodes", args: { action: "create", tree: { name: "New" } } }],
      },
      { asset: "original" } as State,
    );
    if (scenario === "unchanged-disk") {
      await assert.rejects(task, (error: unknown) => {
        assert(error instanceof Fault);
        assert.equal(error.code, "PREFAB_SAVE_NOT_PERSISTED");
        assert.equal(error.details.editSaved, false);
        return true;
      });
      assert.equal(refs, 0);
    } else {
      const result = await task;
      assert.equal(result.saved, scenario === "saved");
      assert.equal(result.sourceVerified, scenario === "saved");
      assert.equal(refs, 1);
    }
    assert.equal(active, "original");
    assert.equal(saved.size, 0);
    assert.equal(reads, scenario === "no-op" ? 1 : 2);
  }
});

test("D12 sorted public assignment handles middle/reverse inserts, replacement, deletion and old disorder", async () => {
  const track = {} as Parameters<typeof put>[2];
  for (const curve of [new RealCurve(), new QuatCurve(), new ObjectCurve()]) {
    const value = (t: number) =>
      curve instanceof RealCurve
        ? t * 10
        : curve instanceof QuatCurve
          ? { x: 0, y: 0, z: 0, w: 1 }
          : String(t);
    for (const time of [1, 0, 0.5, 0.25, 0.75])
      await put(
        curve as unknown as Parameters<typeof put>[0],
        { time, value: value(time) },
        track,
        1,
      );
    assert.deepEqual(
      curve.values.map((k) => k.time),
      [0, 0.25, 0.5, 0.75, 1],
    );
    await put(
      curve as unknown as Parameters<typeof put>[0],
      { time: 0.5, value: value(0.5) },
      track,
      1,
    );
    assert.equal(curve.values.length, 5);
    curve.removeKeyframe(2);
    await put(
      curve as unknown as Parameters<typeof put>[0],
      { time: 0.5, value: value(0.5) },
      track,
      1,
    );
    assert.deepEqual(
      curve.values.map((k) => k.time),
      [0, 0.25, 0.5, 0.75, 1],
    );
    curve.values = [
      curve.values[2],
      curve.values[0],
      curve.values[4],
      curve.values[1],
      curve.values[3],
    ];
    normalizeCurve(curve as unknown as Parameters<typeof normalizeCurve>[0]);
    assert.deepEqual(
      curve.values.map((k) => k.time),
      [0, 0.25, 0.5, 0.75, 1],
    );
    curve.values.push({ ...curve.values[0] });
    assert.throws(() => normalizeCurve(curve as unknown as Parameters<typeof normalizeCurve>[0]), {
      code: "DUPLICATE_KEYFRAME",
    });
  }
  const curve = new RealCurve();
  await put(
    curve as unknown as Parameters<typeof put>[0],
    { time: 0, value: 0, interpolation: "cubic", rightTangent: 10 },
    track,
    1,
  );
  await put(curve as unknown as Parameters<typeof put>[0], { time: 1, value: 10 }, track, 1);
  await put(curve as unknown as Parameters<typeof put>[0], { time: 0.5, value: 20 }, track, 1);
  assert.equal((curve.values[0].value as { rightTangent: number }).rightTangent, 10);
  assert.deepEqual(
    curve.values.map((k) => k.time),
    [0, 0.5, 1],
  );
  const state = JSON.stringify(curve.values);
  await assert.rejects(
    put(curve as unknown as Parameters<typeof put>[0], { time: 0.5, value: NaN }, track, 1),
  );
  assert.equal(JSON.stringify(curve.values), state);
});

test("D09 scene IPC retains structured sync/async failures without changing successful results", async () => {
  const failure = new Fault("TERRAIN_ACTIVE_IN_SCENE", "Close referencing scene", {
    asset: "terrain",
    nodes: ["node"],
  });
  for (const method of [
    () => {
      throw failure;
    },
    async () => {
      throw failure;
    },
  ]) {
    const protectedMethod = sceneMethod(method);
    const gateway = new EditorGateway({
      Message: { request: async () => JSON.parse(JSON.stringify(await protectedMethod())) },
    } as unknown as EditorApi);
    await assert.rejects(gateway.script("terrainWriteGuard", "terrain"), (e: unknown) => {
      assert(e instanceof Fault);
      assert.equal(e.code, failure.code);
      assert.deepEqual(e.details, failure.details);
      return true;
    });
    assert.equal(gateway.recovery(), null);
  }
  const gateway = new EditorGateway({
    Message: { request: async () => sceneMethod(() => ({ safe: true }))() },
  } as unknown as EditorApi);
  assert.deepEqual(await gateway.script("terrainWriteGuard", "terrain"), { safe: true });
});

test("D10 nested Terrain prefab conversion rejects before history or scene mutations", async () => {
  let mutations = 0;
  const rows = [
    { uuid: "parent", parent: null, components: [] },
    { uuid: "child", parent: "parent", components: [{ uuid: "terrain", type: "cc.Terrain" }] },
  ];
  const deps = {
    db: async () => ({ uuid: "scene" }),
    newUrl: async () => {},
    locate: async () => {},
    script: async (method: string) => {
      assert.equal(method, "flatten");
      return rows;
    },
    subtree: () => rows,
    scene: async () => {
      mutations++;
      throw Error("Unexpected mutation");
    },
    batch: async () => {
      mutations++;
      throw Error("Unexpected creation");
    },
  } as unknown as PrefabsDependencies;
  const prefabs = new Prefabs(deps);
  await assert.rejects(
    prefabs.atomicPrefabConversion({ node: "parent", url: "db://assets/Test.prefab" }, {
      asset: "scene",
    } as State),
    (e: unknown) => {
      assert(e instanceof Fault);
      assert.equal(e.code, "UNSUPPORTED_TERRAIN_PREFAB");
      assert.deepEqual(e.details.nodes, ["child"]);
      return true;
    },
  );
  assert.equal(mutations, 0);
  let reads = 0;
  deps.input = () => {
    reads++;
    return { children: [{ name: "Nested", components: [{ type: "cc.Terrain" }] }] };
  };
  await assert.rejects(
    prefabs.atomicPrefabConversion({ file: "fixture.json", url: "db://assets/Test.prefab" }, {
      asset: "scene",
    } as State),
    (e: unknown) => e instanceof Fault && e.code === "UNSUPPORTED_TERRAIN_PREFAB",
  );
  assert.equal(reads, 1);
  assert.equal(mutations, 0);
});

test("D11 effective tile size matches native quantization without repeated rounding on saves", () => {
  for (const requested of [0.29, 0.58, 0.01, 1, 8]) {
    let data = createData({ tileSize: requested, weightMapSize: 4 });
    const effective = Math.floor(requested * 100) / 100;
    assert.equal(data.tileSize, effective);
    assert.equal(encodeTerrain(data).readDoubleLE(4), requested);
    for (let save = 0; save < 3; save++) {
      data = decodeTerrain(encodeTerrain(data));
      data = changeTerrain(data, { op: "configure", config: { lightMapSize: 64 } });
      assert.equal(data.tileSize, effective);
      assert.equal(encodeTerrain(data).readDoubleLE(4), requested);
    }
  }
  const changed = changeTerrain(createData({ tileSize: 8, weightMapSize: 4 }), {
    op: "configure",
    config: { tileSize: 0.29 },
  });
  assert.equal(changed.tileSize, 0.28);
});

test("D11 imported terrain verification rejects native config/buffer mismatches", async () => {
  const data = createData({ tileSize: 0.29, weightMapSize: 4 });
  const imported = {
    config: { tileSize: 0.28, blockCount: [1, 1], weightMapSize: 4, lightMapSize: 128 },
    heightCount: 1089,
    normalCount: 3267,
    weightCount: 64,
    blockLayerCount: 4,
  };
  const context = { script: async () => imported } as unknown as Parameters<
    typeof verifyImportedTerrain
  >[0];
  assert.deepEqual(await verifyImportedTerrain(context, "terrain", data), imported);
  imported.config.tileSize = 0.29;
  await assert.rejects(
    verifyImportedTerrain(context, "terrain", data),
    (e: unknown) => e instanceof Fault && e.code === "TERRAIN_IMPORT_MISMATCH",
  );
  imported.config.tileSize = 0.28;
  imported.weightCount = 0;
  await assert.rejects(
    verifyImportedTerrain(context, "terrain", data),
    (e: unknown) => e instanceof Fault && e.code === "TERRAIN_IMPORT_MISMATCH",
  );
});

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
