import type { EditorArgs } from "../editor/requests";
import type { AnimationArgs } from "../features/animations/requests";
import type { AssetArgs } from "../features/assets/requests";
import type { NodeArgs } from "../features/nodes/requests";
import type { PrefabArgs } from "../features/prefabs/requests";
import type { PreviewArgs } from "../features/preview/requests";
import type { SceneArgs } from "../features/scenes/requests";
export interface ToolArgsMap {
  editor_status: EditorArgs;
  find_nodes: NodeArgs;
  get_hierarchy: NodeArgs;
  inspect_properties: NodeArgs;
  edit_nodes: NodeArgs;
  edit_components: NodeArgs;
  set_properties: NodeArgs;
  apply_edits: NodeArgs;
  edit_history: NodeArgs;
  manage_scene: SceneArgs;
  manage_prefab: PrefabArgs;
  edit_prefab_overrides: PrefabArgs;
  query_assets: AssetArgs;
  edit_asset_properties: AssetArgs;
  manage_assets: AssetArgs;
  capture_prefab: PreviewArgs;
  run_scene: PreviewArgs;
  manage_animation: AnimationArgs;
}
export type ToolName = keyof ToolArgsMap;
