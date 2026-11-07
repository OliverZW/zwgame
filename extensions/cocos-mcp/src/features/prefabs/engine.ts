import * as cc from "cc";
import { prefabOf, root } from "../../scene/tree";
import { assert, check } from "../../shared/errors";
import type { Locator } from "./types";
export function unpackData(node: cc.Node) {
  const p = prefabOf(node);
  function serial(value: unknown, seen = new Set()): unknown {
    if (value instanceof cc.Node || value instanceof cc.Component) {
      return { uuid: value.uuid };
    }
    if (value instanceof cc.Asset) {
      return { uuid: value._uuid };
    }
    if (!value || typeof value !== "object") {
      return value;
    }
    if (seen.has(value)) {
      return { circular: true };
    }
    seen.add(value);
    const result: unknown = Array.isArray(value)
      ? (value as unknown[]).map((v) => serial(v, seen))
      : Object.fromEntries(
          Object.entries(value as Record<string, unknown>)
            .filter(([k]) => !k.startsWith("_"))
            .map(([k, v]) => [k, serial(v, seen)]),
        );
    seen.delete(value);
    return result;
  }
  const instance = p?.instance || prefabOf(p?.root)?.instance;
  return p
    ? {
        asset: p.asset?._uuid || prefabOf(p.root)?.asset?._uuid,
        fileId: p.fileId,
        root: p.root?.uuid,
        instance: instance ? serial(instance) : null,
      }
    : null;
}
export const find = (uuid: string) => {
  let out: cc.Node | cc.Component | undefined;
  const visit = (n: cc.Node | null): void => {
    if (!n) {
      return;
    }
    if (n.uuid === uuid) {
      out = n;
    }
    for (const c of n.components) {
      if (c.uuid === uuid) {
        out = c;
      }
    }
    for (const child of n.children) {
      visit(child);
    }
  };
  visit(root());
  return out;
};
export const fileId = (object: cc.Node | cc.Component) =>
  object instanceof cc.Component ? object.__prefab?.fileId : prefabOf(object)?.fileId;
export const nodeOf = (object: cc.Node | cc.Component) =>
  object instanceof cc.Component ? object.node : object;
export const instanceChain = (node: cc.Node) => {
  const ids: string[] = [];
  for (let n: cc.Node | null = node; n; n = n.parent) {
    const id = prefabOf(n)?.instance?.fileId;
    if (id) {
      ids.unshift(id);
    }
  }
  return ids;
};
export function overrides(uuid: string) {
  const n = cce.Node.query(uuid);
  if (!n) {
    throw new Error("TARGET_NOT_FOUND");
  }
  const dump = cce.Node.queryDump(uuid);
  const removedComponents: Array<{ fileID: string; fileId: string; node: string }> = [];
  const seen = new Set<string>();
  const instanceRoot = prefabOf(n)?.root || n;
  const collect = (node: cc.Node): void => {
    if (node !== n && (prefabOf(node)?.root || node) !== instanceRoot) {
      return;
    }
    for (const entry of cce.Node.queryDump(node.uuid)?.removedComponents || []) {
      const key = node.uuid + ":" + entry.fileID;
      if (!seen.has(key)) {
        seen.add(key);
        removedComponents.push({ fileID: entry.fileID, fileId: entry.fileID, node: node.uuid });
      }
    }
    for (const child of node.children) {
      collect(child);
    }
  };
  collect(n);
  return {
    prefab: unpackData(n),
    removedComponents,
    removedComponentsScope: "queried-subtree-in-current-instance",
    mountedRoot: dump?.mountedRoot || null,
  };
}
export async function revertPrefab(uuid: string) {
  return cce.Prefab.revertPrefab(uuid);
}
export function describeTargets(uuids: string[]) {
  return uuids.map((uuid: string) => {
    const object = assert(find(uuid), "TARGET_NOT_FOUND", "Cannot describe source object", {
      uuid,
    });
    const node = nodeOf(object),
      steps = [];
    for (let n: cc.Node | null = node; n && n !== root(); n = n.parent) {
      steps.unshift({ index: n.getSiblingIndex(), name: n.name });
    }
    const component = object instanceof cc.Component;
    const type = component ? cc.js.getClassName(object) : "cc.Node";
    const componentIndex = component
      ? node.components.filter((c) => cc.js.getClassName(c) === type).indexOf(object)
      : undefined;
    return {
      liveUuid: uuid,
      fileId: fileId(object) || null,
      nodeFileId: fileId(node) || null,
      instanceChain: instanceChain(node),
      steps,
      type,
      ...(component ? { componentIndex } : {}),
    };
  });
}
export function resolveLocator(locator: Locator) {
  let object: cc.Node | cc.Component | undefined;
  if (locator.fileId) {
    const matches: Array<cc.Node | cc.Component> = [];
    const visit = (n: cc.Node | null): void => {
      if (!n) {
        return;
      }
      if (JSON.stringify(instanceChain(n)) === JSON.stringify(locator.instanceChain || [])) {
        if (fileId(n) === locator.fileId && locator.type === "cc.Node") {
          matches.push(n);
        }
        for (const c of n.components) {
          if (fileId(c) === locator.fileId && cc.js.getClassName(c) === locator.type) {
            matches.push(c);
          }
        }
      }
      for (const child of n.children) {
        visit(child);
      }
    };
    visit(root());
    check(matches.length, "STALE_REFERENCE", "Source fileId no longer exists", {
      fileId: locator.fileId,
    });
    check(
      matches.length === 1,
      "AMBIGUOUS_REFERENCE",
      "Source fileId has multiple matching instances; obtain a fresh reference",
    );
    object = matches[0];
  } else {
    let node = root();
    for (const step of locator.steps || []) {
      const parent = node;
      node = parent?.children[step.index];
      check(
        node?.name === step.name,
        "STALE_REFERENCE",
        "Source hierarchy changed; obtain a fresh reference",
      );
      check(
        parent.children.filter((n) => n.name === step.name).length === 1,
        "AMBIGUOUS_REFERENCE",
        "Structural source reference is ambiguous; use a fileId reference",
      );
    }
    if (locator.nodeFileId) {
      check(fileId(node) === locator.nodeFileId, "STALE_REFERENCE", "Source node identity changed");
    }
    check(
      JSON.stringify(instanceChain(node)) === JSON.stringify(locator.instanceChain || []),
      "STALE_REFERENCE",
      "Nested source instance changed",
    );
    object =
      locator.type === "cc.Node"
        ? node
        : node?.components.filter((c) => cc.js.getClassName(c) === locator.type)[
            locator.componentIndex ?? 0
          ];
  }
  return assert(object?.uuid, "STALE_REFERENCE", "Source reference cannot be resolved");
}
