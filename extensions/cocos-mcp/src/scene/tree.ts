import * as cc from "cc";
import type { NodeRow } from "../features/nodes/types";
export type PrefabData = cc.Node["_prefab"];
export function prefabOf(node: cc.Node | null | undefined): PrefabData {
  return node
    ? (
        node as unknown as {
          _prefab: PrefabData;
        }
      )._prefab
    : null;
}
export function root() {
  return cce.Scene.rootNode;
}
export function editable(node: cc.Node) {
  const flags = cc.CCObject.Flags;
  return node === root() || !(node.hideFlags & (flags.DontSave | flags.HideInHierarchy));
}
export function walk(node: cc.Node, fn: (node: cc.Node) => void) {
  if (!node || !editable(node)) {
    return;
  }
  fn(node);
  for (const child of node.children) {
    walk(child, fn);
  }
}
export function locate(uuid: string) {
  let found:
    | {
        node: string;
        componentIndex: number;
      }
    | undefined;
  walk(root(), (node: cc.Node) => {
    if (node.uuid === uuid) {
      found = { node: node.uuid, componentIndex: -1 };
    }
    node.components.forEach((comp, i) => {
      if (comp.uuid === uuid) {
        found = { node: node.uuid, componentIndex: i };
      }
    });
  });
  if (!found) {
    throw new Error(`TARGET_NOT_FOUND: ${uuid}`);
  }
  return found;
}
export function flatten() {
  const result: NodeRow[] = [];
  function visit(node: cc.Node, depth: number, path: string) {
    if (!editable(node)) {
      return;
    }
    const next = path ? `${path}/${node.name}` : node.name;
    result.push({
      uuid: node.uuid,
      name: node.name,
      parent: node.parent?.uuid || null,
      active: node.active,
      childCount: node.children.filter(editable).length,
      depth,
      path: next,
      layer: node.layer,
      components: node.components.map((c) => ({ uuid: c.uuid, type: cc.js.getClassName(c) })),
      prefab: prefabOf(node)?.asset?._uuid || null,
    });
    for (const child of node.children) {
      visit(child, depth + 1, next);
    }
  }
  if (root()) {
    visit(root(), 0, "");
  }
  return result;
}
export function serializable(value: unknown) {
  if (typeof EditorExtends === "undefined" || typeof EditorExtends.serialize !== "function") {
    throw new Error("UNSUPPORTED_CAPABILITY: EditorExtends.serialize");
  }
  return EditorExtends.serialize(value);
}
export function editingContent() {
  const node = root();
  if (!node) throw new Error("EDITOR_NOT_READY: No editable root");
  return serializable(node);
}
