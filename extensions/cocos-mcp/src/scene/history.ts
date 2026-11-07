import { assert, check } from "../shared/errors";
import type { HistoryCheckpoint, UndoCommand } from "../types/editor-native";
import { root } from "./tree";
export const historyCheckpoints = new Map<string, HistoryCheckpoint>();
export const manager = () => cce.SceneFacadeManager.getCurrentFacade()._undoMgr;
export async function saveEditingTarget(expectedAsset: string) {
  const facade = cce.SceneFacadeManager.getCurrentFacade();
  check(
    typeof facade.saveScene === "function" && typeof facade.queryCurrentSceneUuid === "function",
    "UNSUPPORTED_CAPABILITY",
    "Creator does not expose the native Prefab save facade",
  );
  check(
    expectedAsset && facade.queryCurrentSceneUuid() === expectedAsset,
    "EDIT_CONTEXT_CHANGED",
    "Editing target changed before saving the Prefab",
    { expectedAsset },
  );
  const result = await facade.saveScene(false);
  check(result !== false, "SAVE_FAILED", "Creator rejected saving the active Prefab");
  check(
    cce.SceneFacadeManager.getCurrentFacade() === facade &&
      facade.queryCurrentSceneUuid() === expectedAsset,
    "EDIT_CONTEXT_CHANGED",
    "Editing target changed while saving the Prefab; inspect the saved asset before retrying",
    { expectedAsset, saveCompleted: true },
  );
  check(!(await facade.querySceneDirty()), "SAVE_FAILED", "Prefab remains dirty after saving");
  return { saved: true };
}
export function historyCheckpoint() {
  const manager = cce.SceneFacadeManager.getCurrentFacade()._undoMgr;
  if (!Array.isArray(manager?._commandArray)) {
    throw new Error("UNSUPPORTED_CAPABILITY: undo history checkpoint");
  }
  const id = `${Date.now()}-${Math.random()}`;
  historyCheckpoints.set(id, {
    manager,
    commands: manager._commandArray.slice(),
    index: manager._index,
    contextRoot: root()?.uuid,
    saved: manager._lastSavedCommand,
    manual: manager._manualCommands?.slice(),
    auto: manager._autoCommands?.slice(),
  });
  return id;
}
export function finishHistoryCheckpoint(id: string, restore: boolean) {
  const checkpoint = historyCheckpoints.get(id);
  if (!checkpoint) {
    return;
  }
  if (restore) {
    check(
      root()?.uuid === checkpoint.contextRoot,
      "EDIT_CONTEXT_CHANGED",
      "Cannot restore history in another editing root",
    );
    const current = manager();
    check(
      current === checkpoint.manager,
      "EDIT_CONTEXT_CHANGED",
      "Cannot restore history in another undo manager",
    );
    current._commandArray = checkpoint.commands;
    current._index = checkpoint.index;
    current._lastSavedCommand = checkpoint.saved;
    if (checkpoint.manual) current._manualCommands = checkpoint.manual;
    if (checkpoint.auto) current._autoCommands = checkpoint.auto;
  }
  historyCheckpoints.delete(id);
}
export function mergeHistoryCheckpoint(id: string, tag: string) {
  const checkpoint = assert(
    historyCheckpoints.get(id),
    "UNDO_UNAVAILABLE",
    "History checkpoint expired",
  );
  const current = manager();
  check(
    current === checkpoint.manager,
    "EDIT_CONTEXT_CHANGED",
    "Cannot merge history across editing targets",
  );
  check(
    Number.isInteger(current._index),
    "UNDO_UNAVAILABLE",
    "Creator history index is unsupported",
  );
  check(
    !current._manualCommands?.length && !current._autoCommands?.length,
    "UNDO_BUSY",
    "Creator has not completed pending history commands",
  );
  const old = new Set(checkpoint.commands);
  const start = current._commandArray.findIndex((command) => !old.has(command));
  if (start < 0) {
    return { mergedCommands: 0 };
  }
  const commands = current._commandArray.slice(start);
  check(
    commands.every(
      (c) =>
        !old.has(c) &&
        c.undoData instanceof Map &&
        c.redoData instanceof Map &&
        typeof c.applyData === "function",
    ),
    "UNDO_UNSUPPORTED_COMMAND",
    "Creator history cannot safely group this conversion",
  );
  const grouped = Object.create(Object.getPrototypeOf(commands[0])) as UndoCommand;
  Object.assign(grouped, commands[0], {
    tag,
    custom: true,
    auto: false,
    id: "cocos-mcp-" + id,
    undoData: new Map(),
    redoData: new Map(),
    uuids: [],
  });
  for (const command of commands) {
    for (const [uuid, dump] of command.undoData) {
      if (!grouped.undoData.has(uuid)) {
        grouped.undoData.set(uuid, dump);
      }
    }
    for (const [uuid, dump] of command.redoData) {
      grouped.redoData.set(uuid, dump);
    }
  }
  grouped.uuids = [...new Set([...grouped.undoData.keys(), ...grouped.redoData.keys()])];
  current._commandArray.splice(start, commands.length, grouped);
  current._index -= commands.length - 1;
  if (current._lastSavedCommand && commands.includes(current._lastSavedCommand)) {
    current._lastSavedCommand = grouped;
  }
  current.updateDump?.(grouped.uuids, true);
  return { mergedCommands: commands.length, undoUnit: "prefab-conversion-and-references" };
}
export function synchronizationState() {
  const facade = cce.SceneFacadeManager.getCurrentFacade();
  return {
    recording: !!facade._undoMgr?._manualCommands?.length,
    manualRecordings: facade._undoMgr?._manualCommands?.length || 0,
    autoRecordings: facade._undoMgr?._autoCommands?.length || 0,
  };
}
