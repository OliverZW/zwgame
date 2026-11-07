import { check } from "../../shared/errors";
export function reorder(uuid: string, index: number) {
  const n = cce.Node.query(uuid);
  if (!n?.parent) {
    throw new Error("TARGET_NOT_FOUND: node or parent");
  }
  const parent = n.parent;
  check(
    index >= 0 && index < parent.children.length,
    "OUT_OF_RANGE",
    "Sibling index is outside parent",
  );
  if (n.getSiblingIndex() === index) {
    return index;
  }
  if (!cce.Prefab.canModifySibling(uuid, index, index - n.getSiblingIndex())) {
    throw new Error("PREFAB_RESTRICTION: sibling order");
  }
  n.setSiblingIndex(index);
  cce.Node.change(parent.uuid, parent);
  return n.getSiblingIndex();
}
