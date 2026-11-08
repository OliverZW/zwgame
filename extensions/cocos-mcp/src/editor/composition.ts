import * as fs from "node:fs";
import { manageTerrain } from "../features/terrain/service";
import { manageAnimation, type AnimationContext } from "../features/animations/service";
import { AssetState } from "../features/assets/content-state";
import { ProjectInput } from "../features/assets/input";
import { Assets } from "../features/assets/service";
import { NodeBatch } from "../features/nodes/batch";
import { NodeEdits } from "../features/nodes/edits";
import { NodeQueries } from "../features/nodes/queries";
import { SourceReferences } from "../features/prefabs/references";
import { Prefabs } from "../features/prefabs/service";
import { PrefabCapture } from "../features/preview/capture";
import { RuntimePreview } from "../features/preview/runtime";
import { Preview } from "../features/preview/service";
import { Documents } from "../features/scenes/documents";
import { Scenes } from "../features/scenes/service";
import { isWrite } from "../mcp/registry";
import type { ToolArgsMap, ToolName } from "../mcp/requests";
import { check, fail, record } from "../shared/errors";
import { projectFile } from "../shared/files";
import { Results } from "../shared/results";
import type { Mutation } from "../shared/types";
import type { EditorApi } from "../types/editor";
import { OperationCoordinator } from "./adapter";
import { ContextState } from "./context-state";
import { EditorGateway } from "./gateway";
import { ResponsePersistence } from "./persistence";
import { EditorSession } from "./session";
import { EditorTools } from "./status";
import type { State } from "./types";
export function createAdapter(editor: EditorApi, project: string): OperationCoordinator {
  const root = fs.realpathSync(project),
    results = new Results(),
    context = new ContextState(),
    assetState = new AssetState(root, projectFile),
    runtimePreview = new RuntimePreview(),
    gateway = new EditorGateway(editor);
  const editorSession: EditorSession = new EditorSession({
    get editor() {
      return editor;
    },
    get assetState() {
      return assetState;
    },
    get db() {
      return gateway.db.bind(gateway);
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
  });
  const documents: Documents = new Documents({
    get script() {
      return gateway.script.bind(gateway);
    },
    get db() {
      return gateway.db.bind(gateway);
    },
    get persistence() {
      return context.persistence;
    },
    set persistence(value) {
      context.persistence = value;
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get waitAssets() {
      return assets.waitAssets.bind(assets);
    },
  });
  const assets: Assets = new Assets({
    get assetState() {
      return assetState;
    },
    get componentCache() {
      return editorSession.componentCache;
    },
    set componentCache(value) {
      editorSession.componentCache = value;
    },
    get db() {
      return gateway.db.bind(gateway);
    },
    get persistence() {
      return context.persistence;
    },
    set persistence(value) {
      context.persistence = value;
    },
    get results() {
      return results;
    },
    get root() {
      return root;
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
  });
  const nodeQueries: NodeQueries = new NodeQueries({
    get resolveReference() {
      return sourceReferences.resolveReference.bind(sourceReferences);
    },
    get results() {
      return results;
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
    get snapshots() {
      return editorSession.snapshots;
    },
  });
  const projectInput: ProjectInput = new ProjectInput({
    get root() {
      return root;
    },
  });
  const nodeEdits: NodeEdits = new NodeEdits({
    get editor() {
      return editor;
    },
    get asset() {
      return assets.asset.bind(assets);
    },
    get batchMetrics() {
      return context.batchMetrics;
    },
    set batchMetrics(value) {
      context.batchMetrics = value;
    },
    get components() {
      return editorSession.components.bind(editorSession);
    },
    get input() {
      return projectInput.input.bind(projectInput);
    },
    get lastFocusRequest() {
      return context.lastFocusRequest;
    },
    set lastFocusRequest(value) {
      context.lastFocusRequest = value;
    },
    get locate() {
      return nodeQueries.locate.bind(nodeQueries);
    },
    get propertyTarget() {
      return nodeQueries.propertyTarget.bind(nodeQueries);
    },
    get resolveReference() {
      return sourceReferences.resolveReference.bind(sourceReferences);
    },
    get resolveValues() {
      return sourceReferences.resolveValues.bind(sourceReferences);
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
    get subtree() {
      return nodeQueries.subtree.bind(nodeQueries);
    },
    get waitCompile() {
      return editorSession.waitCompile.bind(editorSession);
    },
  });
  const nodeBatch: NodeBatch = new NodeBatch({
    get editor() {
      return editor;
    },
    get batchMetrics() {
      return context.batchMetrics;
    },
    set batchMetrics(value) {
      context.batchMetrics = value;
    },
    get componentEdit() {
      return nodeEdits.componentEdit.bind(nodeEdits);
    },
    get db() {
      return gateway.db.bind(gateway);
    },
    get input() {
      return projectInput.input.bind(projectInput);
    },
    get lastFocusRequest() {
      return context.lastFocusRequest;
    },
    set lastFocusRequest(value) {
      context.lastFocusRequest = value;
    },
    get locate() {
      return nodeQueries.locate.bind(nodeQueries);
    },
    get nodeEdit() {
      return nodeEdits.nodeEdit.bind(nodeEdits);
    },
    get save() {
      return documents.save.bind(documents);
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
    get setOne() {
      return nodeEdits.setOne.bind(nodeEdits);
    },
  });
  const scenes: Scenes = new Scenes({
    get asset() {
      return assets.asset.bind(assets);
    },
    get batch() {
      return nodeBatch.batch.bind(nodeBatch);
    },
    get db() {
      return gateway.db.bind(gateway);
    },
    get deleteAsset() {
      return assets.deleteAsset.bind(assets);
    },
    get newUrl() {
      return assets.newUrl.bind(assets);
    },
    get persistence() {
      return context.persistence;
    },
    set persistence(value) {
      context.persistence = value;
    },
    get root() {
      return root;
    },
    get save() {
      return documents.save.bind(documents);
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
    get switchGuard() {
      return documents.switchGuard.bind(documents);
    },
    get waitAssets() {
      return assets.waitAssets.bind(assets);
    },
  });
  const sourceReferences: SourceReferences = new SourceReferences({
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
  });
  const prefabs: Prefabs = new Prefabs({
    get input() {
      return projectInput.input.bind(projectInput);
    },
    get asset() {
      return assets.asset.bind(assets);
    },
    get assetFileSnapshot() {
      return assets.assetFileSnapshot.bind(assets);
    },
    get batch() {
      return nodeBatch.batch.bind(nodeBatch);
    },
    get db() {
      return gateway.db.bind(gateway);
    },
    get locate() {
      return nodeQueries.locate.bind(nodeQueries);
    },
    get newUrl() {
      return assets.newUrl.bind(assets);
    },
    get persistence() {
      return context.persistence;
    },
    set persistence(value) {
      context.persistence = value;
    },
    get propertyTarget() {
      return nodeQueries.propertyTarget.bind(nodeQueries);
    },
    get results() {
      return results;
    },
    get save() {
      return documents.save.bind(documents);
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
    get sourceReferences() {
      return sourceReferences.sourceReferences.bind(sourceReferences);
    },
    get state() {
      return editorSession.state.bind(editorSession);
    },
    get subtree() {
      return nodeQueries.subtree.bind(nodeQueries);
    },
    get switchGuard() {
      return documents.switchGuard.bind(documents);
    },
    get waitAssets() {
      return assets.waitAssets.bind(assets);
    },
  });
  const prefabCapture: PrefabCapture = new PrefabCapture({
    get persistence() {
      return context.persistence;
    },
    get asset() {
      return assets.asset.bind(assets);
    },
    get results() {
      return results;
    },
    get root() {
      return root;
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
  });
  const preview: Preview = new Preview({
    get asset() {
      return assets.asset.bind(assets);
    },
    get req() {
      return gateway.req.bind(gateway);
    },
    get results() {
      return results;
    },
    get runtimePreview() {
      return runtimePreview;
    },
    get save() {
      return documents.save.bind(documents);
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get switchGuard() {
      return documents.switchGuard.bind(documents);
    },
    get waitCompile() {
      return editorSession.waitCompile.bind(editorSession);
    },
  });
  const editorTools: EditorTools = new EditorTools({
    get editor() {
      return editor;
    },
    get compileError() {
      return editorSession.compileError;
    },
    get compiling() {
      return editorSession.compiling;
    },
    get components() {
      return editorSession.components.bind(editorSession);
    },
    get diagnostics() {
      return editorSession.diagnostics;
    },
    get lastFocusRequest() {
      return context.lastFocusRequest;
    },
    set lastFocusRequest(value) {
      context.lastFocusRequest = value;
    },
    get results() {
      return results;
    },
    get root() {
      return root;
    },
    get runtimePreview() {
      return runtimePreview;
    },
    get script() {
      return gateway.script.bind(gateway);
    },
  });
  const persistence = new ResponsePersistence(context, gateway, assets);
  const animation: AnimationContext = {
    get asset() {
      return assets.asset.bind(assets);
    },
    get batch() {
      return nodeBatch.batch.bind(nodeBatch);
    },
    get db() {
      return gateway.db.bind(gateway);
    },
    get deleteAsset() {
      return assets.deleteAsset.bind(assets);
    },
    get locate() {
      return nodeQueries.locate.bind(nodeQueries);
    },
    get newUrl() {
      return assets.newUrl.bind(assets);
    },
    get persistence() {
      return context.persistence;
    },
    set persistence(value) {
      context.persistence = value;
    },
    get propertyTarget() {
      return nodeQueries.propertyTarget.bind(nodeQueries);
    },
    get results() {
      return results;
    },
    get root() {
      return root;
    },
    get save() {
      return documents.save.bind(documents);
    },
    get scene() {
      return gateway.scene.bind(gateway);
    },
    get script() {
      return gateway.script.bind(gateway);
    },
    get waitAssets() {
      return assets.waitAssets.bind(assets);
    },
  };
  type Handler = (args: unknown, state: State) => Promise<Mutation>;
  const handler =
    <K extends ToolName>(
      name: K,
      invoke: (args: ToolArgsMap[K], state: State) => Promise<Mutation>,
    ): Handler =>
    (args, state) =>
      invoke(args as ToolArgsMap[K], state);
  const handlers: Record<ToolName, Handler> = {
    manage_terrain: handler("manage_terrain", (a, s) => manageTerrain(animation, a, s)),
    editor_status: handler("editor_status", (a, s) => editorTools.editorStatus(a, s)),
    find_nodes: handler("find_nodes", (a, s) => nodeQueries.findNodes(a, s)),
    get_hierarchy: handler("get_hierarchy", (a, s) => nodeQueries.getHierarchy(a, s)),
    inspect_properties: handler("inspect_properties", (a, s) =>
      nodeQueries.inspectProperties(a, s),
    ),
    edit_nodes: handler("edit_nodes", (a, s) => nodeBatch.batch([{ tool: "edit_nodes", args: a }])),
    edit_components: handler("edit_components", (a, s) =>
      nodeBatch.batch([{ tool: "edit_components", args: a }]),
    ),
    set_properties: handler("set_properties", (a, s) =>
      nodeBatch.batch([{ tool: "set_properties", args: a }]),
    ),
    manage_scene: handler("manage_scene", (a, s) => scenes.manageScene(a, s)),
    manage_prefab: handler("manage_prefab", (a, s) => prefabs.managePrefab(a, s)),
    edit_prefab_overrides: handler("edit_prefab_overrides", (a, s) =>
      a.action === "query" ? prefabs.queryOverrides(a, s) : prefabs.overrideEdit(a, s),
    ),
    query_assets: handler("query_assets", (a, s) => assets.queryAssets(a, s)),
    edit_asset_properties: handler("edit_asset_properties", (a, s) =>
      assets.assetProperties(a, { revision: s.revision, context: s.context }),
    ),
    capture_prefab: handler("capture_prefab", (a, s) =>
      ["list", "delete"].includes(a.action || "")
        ? Promise.resolve(prefabCapture.screenshots(a))
        : prefabCapture.capture(a),
    ),
    run_scene: handler("run_scene", (a, s) => preview.runPreview(a, s)),
    apply_edits: handler("apply_edits", (a, s) => nodeBatch.applyEdits(a)),
    edit_history: handler("edit_history", (a, s) => documents.editHistory(a)),
    manage_assets: handler("manage_assets", (a, s) => assets.manageAssets(a, s)),
    manage_animation: handler("manage_animation", (a, s) => manageAnimation(animation, a, s)),
  };
  return new OperationCoordinator({
    results,
    recovery: () => gateway.recovery(),
    state: () => editorSession.state(),
    waitAssets: () => assets.waitAssets(),
    diagnostic: (value) => editorSession.diagnostic(value),
    dispose: () => {
      runtimePreview.stop();
      editorSession.dispose();
    },
    run: async (name, raw, state) => {
      if (isWrite(name, raw)) {
        check(state.stable, "EDITOR_BUSY", "Wait for a settled content snapshot before writing");
      }
      let args = record(raw);
      for (const key of ["uuid", "node", "parent", "root"]) {
        const value = args[key];
        if (typeof value === "string" && value.startsWith("mcp-ref:")) {
          args = { ...args, [key]: await sourceReferences.resolveReference(value) };
        }
      }
      const invoke = handlers[name as ToolName];
      if (!invoke) {
        fail("UNKNOWN_TOOL", name);
      }
      return persistence.run(name, args, state, () => invoke(args, state));
    },
  });
}
