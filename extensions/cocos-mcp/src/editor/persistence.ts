import type { Assets } from "../features/assets/service";
import { isWrite } from "../mcp/registry";
import type { Mutation } from "../shared/types";
import type { ContextState } from "./context-state";
import type { EditorGateway } from "./gateway";
import type { State } from "./types";
export class ResponsePersistence {
  constructor(
    private context: ContextState,
    private gateway: EditorGateway,
    private assets: Assets,
  ) {}
  async run(
    name: string,
    args: unknown,
    state: State,
    invoke: () => Promise<Mutation>,
  ): Promise<Mutation> {
    const previous = this.context.persistence;
    const changes = (this.context.persistence = {
      saved: new Set<string>(),
      deleted: new Set<string>(),
      deletedFiles: [] as string[],
    });
    try {
      const value = await invoke();
      if (
        !isWrite(name, args) &&
        !changes.saved.size &&
        !changes.deleted.size &&
        !changes.deletedFiles.length
      ) {
        return value;
      }
      const savedAssets = [...changes.saved].filter((id) => !changes.deleted.has(id));
      const activeAsset = await this.gateway.scene("query-current-scene");
      const savedAsset =
        activeAsset !== null && savedAssets.includes(activeAsset)
          ? activeAsset
          : savedAssets.at(-1) || null;
      const info = savedAsset ? await this.assets.asset(savedAsset) : null;
      return {
        ...value,
        saved: savedAssets.length > 0,
        persisted:
          savedAssets.length > 0 || changes.deleted.size > 0 || changes.deletedFiles.length > 0,
        savedAsset,
        savedAssets,
        savedType: info?.type || null,
        activeAsset,
        activeTargetChanged: activeAsset !== state.asset,
        ...(changes.deleted.size ? { deletedAssets: [...changes.deleted] } : {}),
        ...(changes.deletedFiles.length ? { deletedFiles: changes.deletedFiles } : {}),
      };
    } finally {
      this.context.persistence = previous;
    }
  }
}
