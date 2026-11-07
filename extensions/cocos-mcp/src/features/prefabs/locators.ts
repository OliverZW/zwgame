import { check, record, text } from "../../shared/errors";
import type { Locator } from "./types";
export function sourceLocator(value: unknown): Locator & {
  asset: string;
} {
  const v = record(value, "INVALID_REFERENCE");
  const asset = text(v.asset, "source asset"),
    type = text(v.type, "source type");
  check(v.fileId == null || typeof v.fileId === "string", "INVALID_REFERENCE", "Invalid fileId");
  check(
    v.nodeFileId == null || typeof v.nodeFileId === "string",
    "INVALID_REFERENCE",
    "Invalid nodeFileId",
  );
  check(
    Array.isArray(v.instanceChain) &&
      v.instanceChain.length <= 256 &&
      v.instanceChain.every((x: unknown) => typeof x === "string"),
    "INVALID_REFERENCE",
    "Invalid instance chain",
  );
  check(
    Array.isArray(v.steps) && v.steps.length <= 256,
    "INVALID_REFERENCE",
    "Invalid source path",
  );
  const steps = (v.steps as unknown[]).map((item) => {
    const step = record(item, "INVALID_REFERENCE");
    check(
      Number.isInteger(step.index) && Number(step.index) >= 0,
      "INVALID_REFERENCE",
      "Invalid source sibling",
    );
    return { index: Number(step.index), name: text(step.name) };
  });
  if (v.componentIndex !== undefined) {
    check(
      Number.isInteger(v.componentIndex) && Number(v.componentIndex) >= 0,
      "INVALID_REFERENCE",
      "Invalid component index",
    );
  }
  return {
    asset,
    type,
    liveUuid: "",
    fileId: typeof v.fileId === "string" ? v.fileId : null,
    nodeFileId: typeof v.nodeFileId === "string" ? v.nodeFileId : null,
    instanceChain: v.instanceChain as string[],
    steps,
    componentIndex: typeof v.componentIndex === "number" ? v.componentIndex : undefined,
  };
}
