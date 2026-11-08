import { errorData, Fault } from "./errors";
import type { ErrorInfo } from "./types";
interface SceneFailure {
  cocosMcpSceneFailure: 1;
  error: ErrorInfo;
}
// Creator IPC preserves returned data, but discards custom fields on thrown Errors.
export function sceneMethod<A extends unknown[], R>(method: (...args: A) => R) {
  return async (...args: A): Promise<Awaited<R> | SceneFailure> => {
    try {
      return await method(...args);
    } catch (error) {
      return { cocosMcpSceneFailure: 1, error: errorData(error) };
    }
  };
}
export function unwrapSceneResult<T>(value: T | SceneFailure): T {
  if (
    value &&
    typeof value === "object" &&
    "cocosMcpSceneFailure" in value &&
    value.cocosMcpSceneFailure === 1 &&
    "error" in value
  ) {
    const error = (value as SceneFailure).error;
    throw new Fault(error.code, error.message, error.details);
  }
  return value as T;
}
