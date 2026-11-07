import * as path from "node:path";
import type { RuntimePreview } from "../features/preview/runtime";
import * as contract from "../mcp/contract";
import { readJson } from "../shared/json";
import type { Results } from "../shared/results";
import type { Data, Mutation } from "../shared/types";
import type { EditorApi } from "../types/editor";
import type { EditorGateway } from "./gateway";
import type { EditorArgs } from "./requests";
import type { EditorSession } from "./session";
import type { State } from "./types";
export interface EditorToolsDependencies {
  editor: EditorApi;
  compileError: string | null;
  compiling: boolean;
  components: EditorSession["components"];
  diagnostics: Data[];
  lastFocusRequest: Data | null;
  results: Results;
  root: string;
  runtimePreview: RuntimePreview;
  script: EditorGateway["script"];
}
export class EditorTools {
  constructor(private deps: EditorToolsDependencies) {}
  async editorStatus(a: EditorArgs, s: State): Promise<Mutation> {
    const meta: Data = { revision: s.revision, context: s.context };
    if (a.topic === "contract") {
      return this.deps.results.bounded(contract.getCatalog(), a);
    }
    if (a.topic === "ui") {
      return {
        revision: s.revision,
        context: s.context,
        ...(await this.deps.script("viewState")),
        focus: {
          lastRequest: this.deps.lastFocusRequest,
          automaticallyVerified: false,
          verificationScope: "viewport-snapshot-only",
        },
      };
    }
    if (a.topic === "diagnostics") {
      return this.deps.results.page(this.deps.diagnostics, a, {
        revision: s.revision,
        runtimeLogsAvailable: true,
        runtime: this.deps.runtimePreview.status(),
        compiling: this.deps.compiling,
        compileError: this.deps.compileError,
      });
    }
    if (a.topic === "components") {
      return this.deps.results.page(await this.deps.components(a), a, meta);
    }
    const version = this.deps.editor.App.version;
    const project = readJson(path.join(this.deps.root, "package.json"));
    return {
      ...contract.metadata(),
      stable: s.stable,
      settledAt: s.settledAt,
      revisionBasis: s.revisionBasis,
      selectionReadable: true,
      viewportReadable: true,
      runtimeLogsAvailable: true,
      managedBrowserStopSupported: true,
      externalBrowserStopSupported: false,
      project: { path: this.deps.root, name: project.name, uuid: project.uuid },
      version,
      compatibility: version === "3.8.8" ? "target" : "unverified",
      ready: s.ready,
      asset: s.asset,
      mode: s.mode,
      dirty: s.dirty,
      compiling: this.deps.compiling,
      compileError: this.deps.compileError,
      ...meta,
      ...(s.ready ? { capabilities: (await this.deps.script("info")).capabilities } : {}),
    };
  }
}
