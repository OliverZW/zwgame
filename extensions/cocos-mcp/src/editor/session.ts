import * as crypto from "node:crypto";
import type { AssetState } from "../features/assets/content-state";
import * as contract from "../mcp/contract";
import { caught, check, fail } from "../shared/errors";
import { parseJson } from "../shared/json";
import { sleep } from "../shared/time";
import type { Data } from "../shared/types";
import type { EditorApi } from "../types/editor";
import type { EditorGateway } from "./gateway";
import type { EditorArgs } from "./requests";
import type { Snapshot, State } from "./types";
export interface EditorSessionDependencies {
  editor: EditorApi;
  assetState: AssetState;
  db: EditorGateway["db"];
  scene: EditorGateway["scene"];
  script: EditorGateway["script"];
}
export class EditorSession {
  session = crypto.randomUUID();
  snapshots = new Map<string, Snapshot>();
  epoch = 0;
  compiling = false;
  compileError: string | null = null;
  componentCache: Array<{
    name: string;
    cid: string;
    path: string;
  }> | null = null;
  listeners: Array<[string, (...args: unknown[]) => void]> = [];
  diagnostics: Data[] = [];
  constructor(private deps: EditorSessionDependencies) {
    const on = (event: string, fn: (...args: unknown[]) => void) => {
      if (deps.editor.Message.addBroadcastListener) {
        deps.editor.Message.addBroadcastListener(event, fn);
        this.listeners.push([event, fn]);
      }
    };
    const report = (event: string) =>
      this.diagnostic({ event, compiling: this.compiling, compileError: this.compileError });
    on("programming:compile-start", () => {
      this.compiling = true;
      this.compileError = null;
      this.componentCache = null;
      this.epoch++;
      report("programming:compile-start");
    });
    on("programming:compiled", (...args) => {
      this.compiling = false;
      this.epoch++;
      if (args.some((x) => x && typeof x === "object" && "error" in x)) {
        this.compileError = "Script compilation failed";
      }
      report("programming:compiled");
    });
    on("programming:pack-build-end", () => {
      this.compiling = false;
      this.componentCache = null;
      this.epoch++;
      report("programming:pack-build-end");
    });
    for (const event of ["asset-db:asset-change", "asset-db:asset-add", "asset-db:asset-delete"]) {
      on(event, () => {
        this.epoch++;
      });
    }
  }
  async state(): Promise<State> {
    const deadline = Date.now() + 20000;
    let previousKey: string | undefined,
      quietSince = Date.now(),
      observedEpoch = this.epoch,
      samples = 0,
      latest: Omit<State, "stable"> | undefined;
    while (Date.now() < deadline) {
      try {
        if (await this.deps.db("is-busy")) {
          quietSince = Date.now();
          samples = 0;
          await sleep(100);
          continue;
        }
        const ready = await this.deps.scene("query-is-ready");
        const inputs = await this.deps.assetState.snapshot();
        const [asset, mode, dirty, json, rows, synchronization] = ready
          ? await Promise.all([
              this.deps.scene("query-current-scene"),
              this.deps.scene("query-scene-mode"),
              this.deps.scene("query-dirty"),
              this.deps.scene("query-scene-json"),
              this.deps.script("flatten"),
              this.deps.script("synchronizationState"),
            ])
          : [null, null, false, null, [], { recording: false, manualRecordings: 0 }];
        const context = ready ? contract.hash({ asset, mode, root: rows[0]?.uuid }) : null;
        const parsed = typeof json === "string" ? parseJson(json) : json;
        // Event counters are settlement hints, never content versions. Duplicate
        // asset broadcasts with identical disk/scene content cannot invalidate a revision.
        const key = contract.hash({
          context,
          scene: parsed,
          inputs,
          compiling: this.compiling,
          compileError: this.compileError,
        });
        latest = {
          ready,
          asset,
          mode,
          dirty,
          rows,
          context,
          revision: this.session + ":" + key.slice(0, 24),
        };
        if (
          key !== previousKey ||
          observedEpoch !== this.epoch ||
          synchronization.recording ||
          synchronization.manualRecordings ||
          synchronization.autoRecordings
        ) {
          quietSince = Date.now();
          samples = 0;
        } else {
          samples++;
        }
        previousKey = key;
        observedEpoch = this.epoch;
        if (samples >= 3 && Date.now() - quietSince >= 1200) {
          this.snapshots.set(latest.revision, { context, rows });
          while (this.snapshots.size > 32) {
            this.snapshots.delete(this.snapshots.keys().next().value!);
          }
          return {
            ...latest,
            stable: !this.compiling,
            settledAt: new Date().toISOString(),
            revisionBasis: "scene-and-asset-content",
            contentHash: key,
          };
        }
      } catch (errorValue) {
        const error = caught(errorValue);
        if (!["ENOENT", "FILE_NOT_FOUND", "STATE_CHANGED"].includes(error.code)) {
          throw error;
        }
        quietSince = Date.now();
        samples = 0;
      }
      await sleep(100);
    }
    if (latest) {
      return {
        ...latest,
        stable: false,
        settledAt: null,
        reason: "STATE_UNSTABLE",
        revisionBasis: "scene-and-asset-content",
      };
    }
    fail("STATE_UNSTABLE", "Editor did not provide a coherent content snapshot");
  }
  async waitCompile() {
    const deadline = Date.now() + 6e4;
    while (this.compiling) {
      check(Date.now() < deadline, "COMPILE_TIMEOUT", "Script compilation is still running");
      await sleep(100);
    }
    check(!this.compileError, "COMPILE_FAILED", this.compileError || "Script compilation failed");
  }
  async components(args: EditorArgs) {
    if (!this.componentCache) {
      this.componentCache = await this.deps.scene("query-components");
    }
    return this.componentCache.filter(
      (c) =>
        !args.search ||
        `${c.name} ${c.cid} ${c.path}`.toLowerCase().includes(args.search.toLowerCase()),
    );
  }
  diagnostic(entry: Data) {
    this.diagnostics.push({ time: new Date().toISOString(), ...entry });
    if (this.diagnostics.length > 200) {
      this.diagnostics.shift();
    }
  }
  dispose() {
    for (const [event, fn] of this.listeners) {
      this.deps.editor.Message.removeBroadcastListener?.(event, fn);
    }
    this.listeners = [];
  }
}
