import type { EditMetrics } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import { validate } from "../../mcp/registry";
import { assert, caught, check, fail, text as requiredText } from "../../shared/errors";
import { fingerprint } from "../../shared/hash";
import type { Data, Mutation } from "../../shared/types";
import type { EditorApi } from "../../types/editor";
import type { ProjectInput } from "../assets/input";
import type { Documents } from "../scenes/documents";
import type { NodeEdits } from "./edits";
import { operationsFrom } from "./operations";
import type { NodeQueries } from "./queries";
import type { NodeArgs } from "./requests";
import { refs } from "./tree-input";
import type { Operation, PropertyEdit } from "./types";
export interface NodeBatchDependencies {
  editor: EditorApi;
  batchMetrics: EditMetrics | undefined;
  componentEdit: NodeEdits["componentEdit"];
  db: EditorGateway["db"];
  input: ProjectInput["input"];
  lastFocusRequest: Data | null;
  locate: NodeQueries["locate"];
  nodeEdit: NodeEdits["nodeEdit"];
  save: Documents["save"];
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
  setOne: NodeEdits["setOne"];
}
export class NodeBatch {
  constructor(private deps: NodeBatchDependencies) {}
  async batch(operations: Operation[]): Promise<Mutation> {
    for (const op of operations) {
      check(
        ["edit_nodes", "edit_components", "set_properties"].includes(op.tool),
        "INVALID_BATCH_TOOL",
        "Only node/component/property edits are transactional",
      );
      validate(op.tool, op.args);
    }
    const edits = operations.flatMap((op) =>
      op.tool === "edit_nodes" ? op.args.edits || [op.args] : [{ action: "content" }],
    );
    if (edits.length && edits.every((e) => ["select", "focus"].includes(e.action || ""))) {
      let affected = 0;
      for (const e of edits) {
        const ids = (e.uuids || [e.uuid]).map((id) => requiredText(id));
        check(ids.length && ids.every(Boolean), "MISSING_ARGUMENT", "uuid or uuids is required");
        for (const id of ids) {
          await this.deps.locate(id);
        }
        if (e.action === "select") {
          this.deps.editor.Selection.select("node", ids);
        } else {
          await this.deps.scene("focus-camera", ids);
          this.deps.lastFocusRequest = { uuids: ids, time: new Date().toISOString() };
        }
        affected += ids.length;
      }
      return {
        modified: 0,
        uiTargets: affected,
        saved: false,
        contentChanged: false,
        selectedNodes: this.deps.editor.Selection.getSelected("node"),
        focusVerified: false,
        focusStatus: edits.some((e) => e.action === "focus")
          ? "command-submitted"
          : "not-requested",
        focusVerification: "Camera state is observed; target framing is not automatically asserted",
        viewport: await this.deps.script("viewState"),
      };
    }
    const previous = this.deps.batchMetrics;
    const metrics = (this.deps.batchMetrics = { targets: new Set<string>(), propertyEdits: 0 });
    try {
      const ids: Record<string, string> = {},
        pending: PropertyEdit[] = [],
        output: Mutation[][] = [];
      const current = await this.deps.scene("query-current-scene");
      check(
        current && (await this.deps.db("query-asset-info", current)),
        "UNSAVED_TARGET",
        "Create or save a scene before node editing",
      );
      const rows = await this.deps.script("flatten");
      const prefab = String(await this.deps.scene("query-scene-mode")).includes("prefab");
      // Prefab query-scene-json may reflect the saved proxy instead of the live
      // tree. Include live serialization so new children cannot become no-ops.
      const content = async () =>
        fingerprint({
          json: await this.deps.scene("query-scene-json"),
          ...(prefab ? { live: await this.deps.script("editingContent") } : {}),
        });
      const beforeJson = await content();
      const historyCheckpoint = await this.deps.script("historyCheckpoint");
      const record = await this.deps.scene(
        "begin-recording",
        rows.map((n) => n.uuid),
        { tag: "MCP batch", auto: false },
      );
      if (!record) {
        await this.deps.script("finishHistoryCheckpoint", historyCheckpoint, false);
        fail("UNDO_UNAVAILABLE", "Creator did not start an undo record");
      }
      try {
        for (const op of operations) {
          let result: Mutation[];
          if (op.tool === "edit_nodes") {
            const edits = op.args.edits || [op.args];
            result = [];
            for (const edit of edits) {
              result.push(await this.deps.nodeEdit(edit, ids, pending));
            }
          } else if (op.tool === "edit_components") {
            result = [];
            for (const edit of assert(op.args.edits, "MISSING_ARGUMENT", "edits are required")) {
              result.push(await this.deps.componentEdit(refs(edit, ids), ids, pending));
            }
          } else {
            result = [];
            for (const edit of assert(op.args.edits, "MISSING_ARGUMENT", "edits required")) {
              pending.push({
                ...edit,
                uuid: requiredText(edit.uuid),
                path: requiredText(edit.path),
              });
            }
          }
          if (op.id) {
            check(!ids[op.id], "DUPLICATE_TEMP_ID", "Temporary ID already exists");
            ids[op.id] = requiredText(result[0]?.uuid, "created object UUID");
          }
          output.push(result);
        }
        for (const edit of pending) {
          await this.deps.setOne(refs(edit, ids));
        }
        await this.deps.scene("end-recording", record);
      } catch (errorValue) {
        const error = caught(errorValue);
        try {
          await this.deps.scene("end-recording", record);
          if ((await content()) !== beforeJson) {
            await this.deps.scene("undo");
          }
          await this.deps.script("finishHistoryCheckpoint", historyCheckpoint, true);
        } catch (rollbackValue) {
          const rollback = caught(rollbackValue);
          error.details = { ...error.details, rollbackError: rollback.message };
        }
        throw error;
      }
      const contentChanged = (await content()) !== beforeJson;
      await this.deps.script("finishHistoryCheckpoint", historyCheckpoint, !contentChanged);
      if (contentChanged) {
        await this.deps.save();
      }
      return {
        modified: contentChanged ? metrics.targets.size : 0,
        contentChanged,
        noOp: !contentChanged,
        modifiedUnit: "requested-target",
        propertyEdits: metrics.propertyEdits,
        ids,
        objects: output.flat().filter((x) => x?.uuid),
        saved: contentChanged,
      };
    } finally {
      this.deps.batchMetrics = previous;
    }
  }
  async applyEdits(a: NodeArgs): Promise<Mutation> {
    const operations = a.file ? this.deps.input(a.file) : a.operations;
    return this.batch(operationsFrom(operations));
  }
}
