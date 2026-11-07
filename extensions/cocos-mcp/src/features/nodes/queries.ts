import type { EditorGateway } from "../../editor/gateway";
import type { Snapshot, State } from "../../editor/types";
import { check, text as requiredText } from "../../shared/errors";
import { fingerprint } from "../../shared/hash";
import type { Results } from "../../shared/results";
import type { Data, Mutation } from "../../shared/types";
import type { SourceReferences } from "../prefabs/references";
import { atDump, describe, isDump, plain } from "./properties-codec";
import type { NodeArgs } from "./requests";
import type { NodeRow } from "./types";
export interface NodeQueriesDependencies {
  resolveReference: SourceReferences["resolveReference"];
  results: Results;
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
  snapshots: Map<string, Snapshot>;
}
export class NodeQueries {
  constructor(private deps: NodeQueriesDependencies) {}
  async locate(value: unknown) {
    const uuid = await this.deps.resolveReference(requiredText(value, "target UUID"));
    check(uuid, "MISSING_ARGUMENT", "uuid is required");
    return this.deps.script("locate", uuid);
  }
  async propertyTarget(uuid: string, propPath: string) {
    const loc = await this.locate(uuid);
    const dump = await this.deps.scene("query-node", loc.node);
    check(dump, "TARGET_NOT_FOUND", "Node disappeared");
    let actualPath = propPath;
    if (loc.componentIndex >= 0 && dump.__comps__[loc.componentIndex].type === "cc.Animation") {
      const values = dump.__comps__[loc.componentIndex].value;
      const aliases: Record<string, string> = { clips: "_clips", defaultClip: "_defaultClip" };
      if (
        !Object.hasOwn(values, propPath) &&
        aliases[propPath] &&
        Object.hasOwn(values, aliases[propPath])
      ) {
        actualPath = aliases[propPath];
      }
    }
    const path3 =
      loc.componentIndex >= 0 ? "__comps__." + loc.componentIndex + "." + actualPath : actualPath;
    return { node: loc.node, path: path3, dump: atDump(dump, path3) };
  }
  compact(n: NodeRow, fields: string[] | undefined) {
    const keys = fields || ["uuid", "name", "parent", "active", "childCount"];
    return Object.fromEntries(
      keys.filter((k) => Object.hasOwn(n, k)).map((k) => [k, (n as unknown as Data)[k]]),
    );
  }
  subtree(rows: NodeRow[], rootUuid: string | undefined, depth: number) {
    const start2 = rootUuid ? rows.find((n) => n.uuid === rootUuid) : rows[0];
    if (!start2) {
      check(!rootUuid, "TARGET_NOT_FOUND", "Subtree root not found");
      return [];
    }
    const output = [],
      allowed = new Set([start2.uuid]);
    for (const n of rows) {
      if (n.uuid === start2.uuid || allowed.has(n.parent || "")) {
        allowed.add(n.uuid);
        if (n.depth - start2.depth <= depth) {
          output.push(n);
        }
      }
    }
    return output;
  }
  async findNodes(a: NodeArgs, s: State): Promise<Mutation> {
    const meta: Data = { revision: s.revision, context: s.context };
    let rows = this.subtree(s.rows, a.root, 1e4);
    rows = rows.filter(
      (n) =>
        (!a.uuid || n.uuid === a.uuid) &&
        (!a.name || n.name.toLowerCase().includes(a.name.toLowerCase())) &&
        (!a.path || n.path === a.path || n.path.endsWith("/" + a.path)) &&
        (!a.component || n.components.some((c) => c.type === a.component)),
    );
    return this.deps.results.page(
      rows.map((n) => this.compact(n, a.fields)),
      a,
      meta,
    );
  }
  async getHierarchy(a: NodeArgs, s: State): Promise<Mutation> {
    const meta: Data = { revision: s.revision, context: s.context };
    let rows = this.subtree(s.rows, a.root, a.depth ?? 2);
    if (a.sinceRevision) {
      const before = this.deps.snapshots.get(a.sinceRevision);
      check(
        before && before.context === s.context,
        "RESET_REQUIRED",
        "Snapshot expired or editing context changed; request a new subtree",
      );
      const old = new Map(this.subtree(before.rows, a.root, a.depth ?? 2).map((n) => [n.uuid, n]));
      const now = new Set(rows.map((n) => n.uuid));
      rows = [
        ...rows.filter((n) => fingerprint(n) !== fingerprint(old.get(n.uuid))),
        ...[...old.keys()]
          .filter((id) => !now.has(id))
          .map((uuid) => ({ ...old.get(uuid)!, uuid, deleted: true })),
      ];
      meta.propertiesMayHaveChanged = a.sinceRevision !== s.revision;
    }
    return this.deps.results.page(
      rows.map((n) => (n.deleted ? n : this.compact(n, a.fields))),
      a,
      meta,
    );
  }
  async inspectProperties(a: NodeArgs, s: State): Promise<Mutation> {
    const meta: Data = { revision: s.revision, context: s.context };
    const loc = await this.locate(a.uuid),
      nodeDump = await this.deps.scene("query-node", loc.node);
    const dump = loc.componentIndex >= 0 ? nodeDump.__comps__[loc.componentIndex].value : nodeDump;
    const paths = a.paths || Object.keys(dump).filter((k) => isDump(dump[k]));
    const items = paths.map((path3) => {
      const d = atDump(dump, path3);
      return { path: path3, value: plain(d), ...(a.includeSchema ? { schema: describe(d) } : {}) };
    });
    return this.deps.results.page(items, a, { ...meta, uuid: a.uuid });
  }
}
