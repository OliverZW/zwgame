import type { AssetInfo } from "../assets/types";
import { isDeepStrictEqual } from "node:util";
import type { EditMetrics } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import type { EditorSession } from "../../editor/session";
import { validate } from "../../mcp/registry";
import { check, text as requiredText } from "../../shared/errors";
import type { Data, Mutation } from "../../shared/types";
import type { EditorApi } from "../../types/editor";
import type { ProjectInput } from "../assets/input";
import type { Assets } from "../assets/service";
import type { SourceReferences } from "../prefabs/references";
import { validateAssetReferences } from "./asset-references";
import { encode, plain } from "./properties-codec";
import type { NodeQueries } from "./queries";
import { idOf, parseTree, refs } from "./tree-input";
import type { ComponentEdit, NodeEdit, NodeTree, PropertyEdit } from "./types";
export interface NodeEditsDependencies {
  editor: EditorApi;
  asset: Assets["asset"];
  batchMetrics: EditMetrics | undefined;
  components: EditorSession["components"];
  input: ProjectInput["input"];
  lastFocusRequest: Data | null;
  locate: NodeQueries["locate"];
  propertyTarget: NodeQueries["propertyTarget"];
  resolveReference: SourceReferences["resolveReference"];
  resolveValues: SourceReferences["resolveValues"];
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
  subtree: NodeQueries["subtree"];
  waitCompile: EditorSession["waitCompile"];
}
export class NodeEdits {
  constructor(private deps: NodeEditsDependencies) {}
  async setOne(edit: PropertyEdit) {
    edit = {
      ...edit,
      uuid: await this.deps.resolveReference(edit.uuid),
      ...(!edit.reset ? { value: await this.deps.resolveValues(edit.value) } : {}),
    };
    const target = await this.deps.propertyTarget(edit.uuid, edit.path);
    check(!target.dump.readonly, "READ_ONLY_PROPERTY", "Inspector property is read-only");
    const encoded = edit.reset ? undefined : encode(target.dump, edit.value);
    if (!edit.reset) {
      await validateAssetReferences(this.deps, target.dump, plain(encoded));
    }
    if (
      (!edit.reset && isDeepStrictEqual(plain(encoded), plain(target.dump))) ||
      (edit.reset &&
        Object.hasOwn(target.dump, "default") &&
        isDeepStrictEqual(plain(target.dump.default), plain(target.dump)))
    ) {
      return;
    }
    const result = edit.reset
      ? await this.deps.scene("reset-property", { uuid: target.node, path: target.path })
      : await this.deps.scene("set-property", {
          uuid: target.node,
          path: target.path,
          dump: encoded,
        });
    check(result !== false, "PROPERTY_REJECTED", "Creator rejected property", {
      uuid: edit.uuid,
      path: edit.path,
    });
    if (this.deps.batchMetrics) {
      this.deps.batchMetrics.targets.add(edit.uuid);
      this.deps.batchMetrics.propertyEdits++;
    }
  }
  async componentEdit(
    e: ComponentEdit,
    ids: Record<string, string>,
    pending: PropertyEdit[],
    claimedComponents?: Set<string>,
  ): Promise<Mutation> {
    e = {
      ...e,
      ...(e.node ? { node: await this.deps.resolveReference(e.node) } : {}),
      ...(e.uuid ? { uuid: await this.deps.resolveReference(e.uuid) } : {}),
    };
    if (e.action === "add") {
      check(e.node && e.type, "MISSING_ARGUMENT", "add requires node and type");
      await this.deps.waitCompile();
      const types = await this.deps.components({});
      const registered = types.find((c) => c.name === e.type || c.cid === e.type);
      check(
        registered,
        "UNKNOWN_COMPONENT",
        "Component is not registered; compile its script before adding it",
        { type: e.type },
      );
      await this.deps.locate(e.node);
      const before = await this.deps.scene("query-node", e.node);
      const previous = new Set(before.__comps__.map((c) => plain(c.value?.uuid)));
      const matches = (c: (typeof before.__comps__)[number]) =>
        c.type === registered!.name || c.cid === registered!.cid;
      const existing = claimedComponents
        ? before.__comps__.filter(
            (component) =>
              matches(component) && !claimedComponents.has(String(plain(component.value?.uuid))),
          )
        : [];
      check(
        existing.length <= 1,
        "AMBIGUOUS_COMPONENT",
        "Tree component matches multiple existing components",
        { node: e.node, type: e.type },
      );
      let component = existing[0];
      if (!component) {
        const result2 = await this.deps.scene("create-component", {
          uuid: e.node,
          component: registered!.cid,
        });
        check(result2 !== false, "COMPONENT_REJECTED", "Creator rejected component", {
          node: e.node,
          type: e.type,
        });
        const after = await this.deps.scene("query-node", e.node);
        component = after.__comps__.find((c) => !previous.has(plain(c.value?.uuid)) && matches(c))!;
        check(
          component,
          after.__comps__.some(matches) ? "COMPONENT_EXISTS" : "COMPONENT_REJECTED",
          "Creator did not add the requested component; check dependencies or disallowMultiple",
          { node: e.node, type: e.type },
        );
      }
      const uuid = requiredText(plain(component.value?.uuid), "component UUID");
      claimedComponents?.add(uuid);
      if (e.id) {
        check(!ids[e.id], "DUPLICATE_TEMP_ID", "Duplicate component ID");
        ids[e.id] = uuid;
      }
      for (const [path3, value] of Object.entries(e.properties || {})) {
        pending.push({ uuid, path: path3, value });
      }
      this.deps.batchMetrics?.targets.add(uuid);
      return { uuid, node: e.node, type: registered!.name, reused: existing.length === 1 };
    }
    const loc = await this.deps.locate(e.uuid);
    check(loc.componentIndex >= 0, "TYPE_MISMATCH", "Expected component UUID");
    const result = await this.deps.scene(
      e.action === "remove" ? "remove-component" : "reset-component",
      { uuid: e.uuid },
    );
    check(result !== false, "COMPONENT_REJECTED", "Creator rejected component operation");
    this.deps.batchMetrics?.targets.add(requiredText(e.uuid));
    return { modified: 1 };
  }
  async nodeEdit(
    e: NodeEdit,
    ids: Record<string, string>,
    pending: PropertyEdit[],
  ): Promise<Mutation> {
    e = {
      ...e,
      ...(e.uuid ? { uuid: await this.deps.resolveReference(e.uuid) } : {}),
      ...(e.uuids
        ? { uuids: await Promise.all(e.uuids.map((id) => this.deps.resolveReference(id))) }
        : {}),
      ...(e.parent ? { parent: await this.deps.resolveReference(e.parent) } : {}),
    };
    if (e.action === "reorder") {
      const targets = (e.uuids || [e.uuid]).map((id) =>
        typeof id === "string" && id.startsWith("$") ? ids[id.slice(1)] : id,
      );
      const rows = await this.deps.script("flatten");
      if (
        targets.length &&
        targets.every((uuid) => {
          const row = rows.find((n) => n.uuid === uuid);
          return (
            row &&
            rows.filter((n) => n.parent === row.parent).findIndex((n) => n.uuid === uuid) ===
              e.index
          );
        })
      ) {
        return { modified: 0, noOp: true };
      }
    }
    if (e.action === "focus") {
      this.deps.lastFocusRequest = { uuids: e.uuids || [e.uuid], time: new Date().toISOString() };
    }
    const raw = e;
    const action = raw.action;
    if (action === "create") {
      const tree = raw.file ? this.deps.input(raw.file) : raw.tree || { name: raw.name || "Node" };
      const uuid = await this.createTree(
        parseTree(tree),
        raw.parent ? refs(raw.parent, ids) : void 0,
        ids,
        pending,
      );
      return this.countNodeResult({ uuid }, e, ids);
    }
    e = refs(raw, ids);
    const uuids = e.uuids || (e.uuid ? [e.uuid] : []);
    check(uuids.length, "MISSING_ARGUMENT", "uuid or uuids is required");
    for (const id of uuids) {
      await this.deps.locate(id);
    }
    if (action === "delete") {
      await this.deps.scene("remove-node", { uuid: uuids });
      return this.countNodeResult({ removed: uuids.length }, e, ids);
    }
    if (action === "duplicate") {
      const created = await this.deps.scene("duplicate-node", uuids);
      check(created?.length, "NODE_OPERATION_FAILED", "Duplicate produced no nodes");
      return this.countNodeResult({ uuid: created[0], uuids: created }, e, ids);
    }
    if (action === "parent") {
      check(e.parent, "MISSING_ARGUMENT", "parent is required");
      await this.deps.locate(e.parent);
      const rows = await this.deps.script("flatten");
      for (const uuid of uuids) {
        check(
          !this.deps.subtree(rows, uuid, 1e4).some((n) => n.uuid === e.parent),
          "HIERARCHY_CYCLE",
          "Cannot parent a node under its descendant",
        );
      }
      const changed = await this.deps.scene("set-parent", {
        parent: e.parent,
        uuids,
        keepWorldTransform: e.keepWorldTransform !== false,
      });
      check(
        changed?.length === uuids.length,
        "PREFAB_RESTRICTION",
        "Creator rejected reparenting some nodes",
      );
    } else if (action === "reorder") {
      check(e.index !== void 0, "MISSING_ARGUMENT", "index is required");
      for (const uuid of uuids) {
        await this.deps.script("reorder", uuid, e.index);
      }
    } else if (action === "select") {
      this.deps.editor.Selection.select("node", uuids);
    } else if (action === "focus") {
      await this.deps.scene("focus-camera", uuids);
    } else {
      const prop = ({ rename: "name", active: "active", layer: "layer" } as const)[
        requiredText(action) as "rename" | "active" | "layer"
      ];
      check(prop, "INVALID_ARGUMENT", "Unknown node action");
      check(
        e[prop as "name" | "active" | "layer"] !== void 0,
        "MISSING_ARGUMENT",
        `${prop} is required`,
      );
      for (const uuid of uuids) {
        pending.push({ uuid, path: prop, value: e[prop] });
      }
    }
    return this.countNodeResult({ modified: uuids.length }, e, ids);
  }
  async createTree(
    tree: NodeTree,
    parent: string | undefined,
    ids: Record<string, string>,
    pending: PropertyEdit[],
    depth: number = 0,
  ): Promise<string> {
    parent = parent || (await this.deps.script("flatten"))[0]?.uuid;
    check(parent, "EDITOR_NOT_READY", "No editable root for node creation");
    parent = await this.deps.resolveReference(parent);
    await this.deps.locate(parent);
    check(
      tree && typeof tree === "object" && depth < 256,
      "INVALID_TREE",
      "Invalid tree or depth exceeds 256",
    );
    validate("edit_nodes", { action: "create", tree: { ...tree, children: [] } });
    let asset: AssetInfo | undefined;
    if (tree.prefab) {
      asset = await this.deps.asset(tree.prefab);
    }
    const created = await this.deps.scene("create-node", {
      name: tree.name || "Node",
      ...(parent ? { parent } : {}),
      ...(asset ? { assetUuid: asset.uuid, type: "cc.Prefab", canvasRequired: false } : {}),
    });
    const uuid = Array.isArray(created) ? idOf(created[0]) : idOf(created);
    check(uuid, "NODE_CREATION_FAILED", "Creator returned no node UUID");
    await this.deps.locate(uuid);
    if (tree.id) {
      check(!ids[tree.id], "DUPLICATE_TEMP_ID", "Duplicate tree ID");
      ids[tree.id] = uuid;
    }
    if (tree.active !== void 0) {
      pending.push({ uuid, path: "active", value: tree.active });
    }
    for (const [path3, value] of Object.entries(tree.properties || {})) {
      pending.push({ uuid, path: path3, value });
    }
    const claimedComponents = new Set<string>();
    for (const c of tree.components || []) {
      await this.componentEdit(
        { ...c, action: "add", node: uuid },
        ids,
        pending,
        claimedComponents,
      );
    }
    for (const child2 of tree.children || []) {
      await this.createTree(child2, uuid, ids, pending, depth + 1);
    }
    this.deps.batchMetrics?.targets.add(uuid);
    return uuid;
  }
  countNodeResult(result: Mutation, e: NodeEdit, ids: Record<string, string>): Mutation {
    if (!["select", "focus"].includes(e.action || "")) {
      const targets = result.uuids || (result.uuid ? [result.uuid] : e.uuids || [e.uuid]);
      for (const id of targets) {
        if (id) {
          this.deps.batchMetrics?.targets.add(id.startsWith("$") ? ids[id.slice(1)] : id);
        }
      }
    }
    return result;
  }
}
