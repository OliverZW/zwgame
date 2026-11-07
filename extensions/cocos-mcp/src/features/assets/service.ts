import * as fs from "node:fs";
import * as path from "node:path";
import type { PersistenceChanges } from "../../editor/context-state";
import type { EditorGateway } from "../../editor/gateway";
import type { State } from "../../editor/types";
import * as contract from "../../mcp/contract";
import {
  assert,
  caught,
  check,
  fail,
  record,
  text as requiredText,
  safeParts,
  stringValue,
} from "../../shared/errors";
import { assetUrl, projectFile } from "../../shared/files";
import { parseJson } from "../../shared/json";
import type { Results } from "../../shared/results";
import { sleep } from "../../shared/time";
import type { Data, Mutation } from "../../shared/types";
import { materialProperties } from "../materials/service";
import type { AssetState } from "./content-state";
import type { AssetArgs } from "./requests";
import type { AssetInfo } from "./types";
export interface AssetsDependencies {
  assetState: AssetState;
  componentCache: Array<{
    name: string;
    cid: string;
    path: string;
  }> | null;
  db: EditorGateway["db"];
  persistence: PersistenceChanges | null;
  results: Results;
  root: string;
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
}
export class Assets {
  constructor(private deps: AssetsDependencies) {}
  async waitAssets() {
    const deadline = Date.now() + 6e4;
    while (await this.deps.db("is-busy")) {
      check(
        Date.now() < deadline,
        "IMPORT_TIMEOUT",
        "Asset importer is still busy; query status before retrying",
      );
      await sleep(100);
    }
  }
  async asset(value: unknown, writable = false) {
    check(typeof value === "string" && value, "MISSING_ARGUMENT", "asset is required");
    const info = await this.deps.db("query-asset-info", value);
    check(info?.uuid, "ASSET_NOT_FOUND", "Asset not found", { asset: value });
    if (writable) {
      assetUrl(info.url);
      const source = info.uuid.includes("@")
        ? await this.deps.db("query-asset-info", info.uuid.split("@")[0])
        : info;
      check(source?.uuid && !source.readonly, "READ_ONLY_ASSET", "Asset source is read-only");
      projectFile(this.deps.root, source.file || (await this.deps.db("query-path", source.uuid)));
    }
    return info;
  }
  async newUrl(url: string, suffix?: string) {
    assetUrl(url, suffix);
    projectFile(this.deps.root, path.join("assets", url.slice("db://assets/".length)), {
      exists: false,
    });
    check(!(await this.deps.db("query-uuid", url)), "ASSET_EXISTS", "Destination already exists", {
      url,
    });
  }
  async deleteAsset(
    info: AssetInfo,
    force: boolean | undefined,
    s: State,
    suffix?: string,
  ): Promise<{
    deleted: string;
    url: string;
    saved: boolean;
  }> {
    if (suffix) {
      check(info.url.endsWith(suffix), "TYPE_MISMATCH", "Unexpected asset type", {
        expectedSuffix: suffix,
        actualType: info.type,
      });
    }
    check(!info.isDirectory, "DIRECTORY_DELETE_REJECTED", "Delete individual assets explicitly");
    check(
      s.asset !== info.uuid,
      "ACTIVE_ASSET",
      "Close the active editing target before deleting it",
    );
    const users = await this.deps.db("query-asset-users", info.uuid);
    const instances = s.ready ? await this.deps.scene("query-nodes-by-asset-uuid", info.uuid) : [];
    check(
      force || (!users?.length && !instances?.length),
      "ASSET_IN_USE",
      "Asset is referenced; inspect users before using force=true",
      { users, instances },
    );
    await this.deps.db("delete-asset", info.url);
    await this.waitAssets();
    return { deleted: info.uuid, url: info.url, saved: true };
  }
  async manageAssets(a: AssetArgs, s: State): Promise<Mutation> {
    if (a.action === "create") {
      const extensions: Record<string, string | string[]> = {
        json: ".json",
        script: [".ts", ".js"],
        material: ".mtl",
        text: [".txt", ".md", ".csv", ".tsv"],
      };
      const allowed = extensions[requiredText(a.kind, "asset kind")];
      check(
        allowed &&
          (Array.isArray(allowed)
            ? allowed.some((x) => requiredText(a.url).endsWith(x))
            : requiredText(a.url).endsWith(allowed)),
        "TYPE_MISMATCH",
        "Asset extension does not match kind",
      );
      await this.newUrl(requiredText(a.url));
      let content = a.content;
      if (a.kind === "material") {
        check(s.ready, "EDITOR_NOT_READY", "Open a scene before serializing a material");
        content = await this.deps.script(
          "createMaterial",
          path.posix.basename(requiredText(a.url), ".mtl"),
          a.effect || "builtin-unlit",
          a.technique || 0,
        );
      } else {
        check(
          typeof content === "string",
          "MISSING_ARGUMENT",
          "content is required for text/JSON/script assets",
        );
      }
      if (a.kind === "json") {
        try {
          parseJson(content);
        } catch (eValue) {
          const e = caught(eValue);
          fail("INVALID_JSON", e.message);
        }
      }
      check(
        Buffer.byteLength(content) <= 16 * 1024 * 1024,
        "INPUT_TOO_LARGE",
        "Asset content exceeds 16 MiB",
      );
      const created = await this.deps.db("create-asset", a.url, content);
      await this.waitAssets();
      const info = await this.asset(created?.uuid || a.url);
      this.deps.persistence?.saved.add(info.uuid);
      if (a.kind === "script" || /\.(?:ts|js)$/.test(info.url)) {
        this.deps.componentCache = null;
      }
      return {
        uuid: info.uuid,
        url: info.url,
        saved: true,
        compilationRequired: a.kind === "script",
      };
    }
    const info = await this.asset(a.asset, ["write", "delete"].includes(a.action || ""));
    if (a.action === "delete") {
      const value = await this.deleteAsset(info, a.force, s);
      this.deps.persistence?.deleted.add(value.deleted);
      if (/\.(?:ts|js)$/.test(info.url)) {
        this.deps.componentCache = null;
      }
      return value;
    }
    if (a.action === "copy") {
      await this.newUrl(requiredText(a.url));
      check(
        path.posix.extname(requiredText(a.url)) === path.posix.extname(info.url),
        "TYPE_MISMATCH",
        "Copy must preserve the asset extension",
      );
      await this.deps.db("copy-asset", info.url, a.url);
      await this.waitAssets();
      const uuid = await this.deps.db("query-uuid", a.url);
      this.deps.persistence?.saved.add(uuid);
      if (/\.(?:ts|js)$/.test(a.url || "")) {
        this.deps.componentCache = null;
      }
      return { uuid, url: a.url, saved: true };
    }
    check(
      /\.(?:json|txt|md|csv|tsv|ts|js|mtl)$/.test(info.url),
      "TYPE_MISMATCH",
      "read/write accepts UTF-8 project text and material assets",
    );
    if (a.action === "read") {
      const file = projectFile(
        this.deps.root,
        info.file || (await this.deps.db("query-path", info.uuid)),
      );
      check(
        fs.statSync(file).size <= 16 * 1024 * 1024,
        "INPUT_TOO_LARGE",
        "Asset content exceeds 16 MiB",
      );
      return this.deps.results.bounded(
        {
          uuid: info.uuid,
          url: info.url,
          content: fs.readFileSync(file, "utf8"),
          revision: s.revision,
        },
        a,
      );
    }
    check(a.action === "write", "INVALID_ARGUMENT", "Unknown asset action");
    if (info.url.endsWith(".json")) {
      try {
        parseJson(stringValue(a.content));
      } catch (eValue) {
        const e = caught(eValue);
        fail("INVALID_JSON", e.message);
      }
    }
    check(
      Buffer.byteLength(stringValue(a.content)) <= 16 * 1024 * 1024,
      "INPUT_TOO_LARGE",
      "Asset content exceeds 16 MiB",
    );
    if (info.url.endsWith(".mtl")) {
      let data: unknown;
      try {
        data = parseJson(stringValue(a.content));
      } catch (errorValue) {
        const error = caught(errorValue);
        fail("INVALID_JSON", error.message);
      }
      check(
        Array.isArray(data) &&
          (data as unknown[]).some(
            (value) =>
              value && typeof value === "object" && record(value).__type__ === "cc.Material",
          ),
        "TYPE_MISMATCH",
        "Material source must contain a serialized cc.Material",
      );
    }
    const sourceFile = projectFile(
      this.deps.root,
      info.file || (await this.deps.db("query-path", info.uuid)),
    );
    const beforeBytes = fs.readFileSync(sourceFile, "utf8");
    try {
      await this.deps.db("save-asset", info.url, a.content);
      await this.waitAssets();
      check(
        fs.readFileSync(sourceFile, "utf8") === a.content,
        "ASSET_WRITE_REJECTED",
        "Asset source did not retain the requested UTF-8 content",
      );
    } catch (errorValue) {
      const error = caught(errorValue);
      try {
        await this.deps.db("save-asset", info.url, beforeBytes);
        await this.waitAssets();
        error.details = {
          ...error.details,
          rolledBack: fs.readFileSync(sourceFile, "utf8") === beforeBytes,
        };
      } catch (rollbackValue) {
        const rollback = caught(rollbackValue);
        error.details = { ...error.details, rollbackError: rollback.message };
      }
      throw error;
    }
    this.deps.componentCache = null;
    this.deps.persistence?.saved.add(info.uuid);
    return {
      uuid: info.uuid,
      url: info.url,
      saved: true,
      compilationRequired: /\.(ts|js)$/.test(info.url),
    };
  }
  async assetProperties(a: AssetArgs, meta: Data): Promise<Mutation> {
    if (a.action === "refresh") {
      const input = requiredText(a.asset);
      const url = assetUrl(input.startsWith("db://") ? input : (await this.asset(input, true)).url);
      if (a.kind === "material") {
        const info = await this.asset(input, true);
        check(
          info.type === "cc.Material" || info.extends?.includes("cc.Material"),
          "TYPE_MISMATCH",
          "Expected cc.Material asset",
        );
      }
      projectFile(this.deps.root, path.join("assets", url.slice("db://assets/".length)));
      await this.deps.db("refresh-asset", url);
      await this.waitAssets();
      this.deps.componentCache = null;
      return { refreshed: url, saved: true };
    }
    if (a.kind === "material") {
      return materialProperties(
        {
          asset: this.asset.bind(this),
          waitAssets: this.waitAssets.bind(this),
          db: this.deps.db,
          scene: this.deps.scene,
          root: this.deps.root,
          results: this.deps.results,
          persistence: this.deps.persistence,
        },
        a,
        meta,
      );
    }
    if (a.kind === "importer") {
      return this.importerProperties(a, meta);
    }
    fail("INVALID_ARGUMENT", "Expected importer or material kind");
  }
  async importerProperties(a: AssetArgs, meta: Data): Promise<Mutation> {
    const info = await this.asset(a.asset, a.action === "set");
    const read = async () => {
      const raw = await this.deps.db("query-asset-meta", info.uuid);
      return record(typeof raw === "string" ? parseJson(raw) : parseJson(JSON.stringify(raw)));
    };
    const before = await read();
    check(before, "ASSET_NOT_FOUND", "Importer metadata is unavailable");
    if (a.action === "get") {
      return this.deps.results.bounded(
        {
          ...meta,
          uuid: info.uuid,
          userData: before.userData || {},
          ...(a.includeSchema
            ? {
                readOnlyPaths: before.importer === "prefab" ? ["syncNodeName"] : [],
                pathBase: "userData",
              }
            : {}),
        },
        a,
      );
    }
    check(a.edits?.length, "MISSING_ARGUMENT", "edits are required");
    for (const edit of a.edits) {
      check(
        !(before.importer === "prefab" && requiredText(edit.path).split(".")[0] === "syncNodeName"),
        "READ_ONLY_IMPORTER_SETTING",
        "syncNodeName is derived from the Prefab source and cannot be set as an importer option",
        { path: edit.path },
      );
    }
    const data = record(parseJson(JSON.stringify(before)));
    for (const edit of a.edits) {
      const parts = safeParts(requiredText(edit.path));
      let target = record(data.userData || (data.userData = {}));
      for (const key of parts.slice(0, -1)) {
        check(
          target[key] && typeof target[key] === "object",
          "PROPERTY_NOT_FOUND",
          "Importer path does not exist",
          { path: edit.path },
        );
        target = record(target[key]);
      }
      check(
        Object.hasOwn(target, parts[parts.length - 1]),
        "PROPERTY_NOT_FOUND",
        "Importer setting does not exist",
        { path: edit.path },
      );
      const old = target[parts[parts.length - 1]];
      check(
        old === null || typeof old === typeof edit.value,
        "TYPE_MISMATCH",
        "Importer value type mismatch",
      );
      target[parts[parts.length - 1]] = edit.value;
    }
    await this.deps.db("save-asset-meta", info.uuid, JSON.stringify(data));
    const source = info.uuid.includes("@")
      ? await this.deps.db("query-asset-info", info.uuid.split("@")[0])
      : info;
    await this.deps.db(
      "reimport-asset",
      assert(source, "ASSET_NOT_FOUND", "Source asset not found").url,
    );
    await this.waitAssets();
    const value = { uuid: info.uuid, saved: true };
    const after = await read(),
      mismatches = [];
    const at = (root: unknown, key: string): unknown =>
      key
        .split(".")
        .reduce<unknown>(
          (v, part) => (v && typeof v === "object" ? record(v)[part] : undefined),
          root,
        );
    for (const edit of a.edits) {
      if (
        contract.hash(at(after.userData, requiredText(edit.path))) !== contract.hash(edit.value)
      ) {
        mismatches.push({
          path: edit.path,
          requested: edit.value,
          actual: at(after.userData, requiredText(edit.path)),
        });
      }
    }
    if (mismatches.length) {
      let rolledBack = false;
      try {
        await this.deps.db("save-asset-meta", info.uuid, JSON.stringify(before));
        const source = info.uuid.includes("@")
          ? await this.asset(info.uuid.split("@")[0], true)
          : info;
        await this.deps.db("reimport-asset", source.url);
        await this.waitAssets();
        rolledBack = contract.hash((await read()).userData) === contract.hash(before.userData);
      } catch (errorValue) {
        const error = caught(errorValue);
        fail(
          "IMPORTER_VALUE_REJECTED",
          "Importer did not retain the requested settings; rollback failed",
          { mismatches, rollbackError: error.message },
        );
      }
      fail("IMPORTER_VALUE_REJECTED", "Importer did not retain the requested settings", {
        mismatches,
        rolledBack,
      });
    }
    this.deps.persistence?.saved.add(info.uuid);
    return {
      ...value,
      modified: a.edits.filter(
        (edit) =>
          contract.hash(at(before.userData, requiredText(edit.path))) !== contract.hash(edit.value),
      ).length,
      verified: true,
      effectiveChanges: a.edits.map((edit) => ({
        path: edit.path,
        value: at(after.userData, requiredText(edit.path)),
      })),
    };
  }
  async queryAssets(a: AssetArgs, s: State): Promise<Mutation> {
    const meta: Data = { revision: s.revision, context: s.context };
    const mode = a.mode || (a.asset ? "info" : "search");
    let value: unknown;
    if (mode === "search") {
      value = await this.deps.db("query-assets", {
        pattern: a.pattern || "db://assets/**",
        ...(a.type ? { ccType: a.type } : {}),
      });
    } else {
      const asset = await this.asset(a.asset);
      value =
        mode === "info"
          ? asset
          : await this.deps.db(
              {
                meta: "query-asset-meta",
                users: "query-asset-users",
                dependencies: "query-asset-dependencies",
              }[mode as "meta" | "users" | "dependencies"],
              asset.uuid,
            );
    }
    if (mode === "search") {
      value = (value as AssetInfo[]).map((i) => ({
        uuid: i.uuid,
        url: i.url,
        type: i.type,
        isSubAsset: i.isSubAsset,
      }));
    }
    return Array.isArray(value)
      ? this.deps.results.page(value, a, meta)
      : this.deps.results.bounded({ ...meta, data: value }, a);
  }
  async assetFileSnapshot(uuid: string) {
    const info = await this.asset(uuid);
    const file = projectFile(
      this.deps.root,
      info.file || (await this.deps.db("query-path", info.uuid)),
    );
    return { uuid: info.uuid, hash: await this.deps.assetState.read(file) };
  }
}
