import * as crypto from "node:crypto";
import { hash, metadata } from "../mcp/contract";
import { isWrite, validate } from "../mcp/registry";
import { assert, caught, check, errorData, text } from "../shared/errors";
import type { Results } from "../shared/results";
import type { Mutation, RequestEnvelope } from "../shared/types";
import type { Job, State } from "./types";
export interface CoordinatorDependencies {
  results: Results;
  state(): Promise<State>;
  run(name: string, args: unknown, state: State): Promise<Mutation>;
  waitAssets(): Promise<void>;
  diagnostic(value: Record<string, unknown>): void;
  dispose(): void;
  recovery?(): Mutation | null;
}
export class OperationCoordinator {
  private jobs = new Map<string, Job>();
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private deps: CoordinatorDependencies) {}
  dispose(): void {
    this.deps.dispose();
  }
  async execute(
    name: string,
    raw: unknown,
    operationId: string = crypto.randomUUID(),
  ): Promise<Mutation> {
    try {
      validate(name, raw);
      const args = raw as RequestEnvelope & { topic?: string };
      const requestHash = hash({ name, args });
      if (name === "edit_history" && args.action === "status") {
        const job = assert(
          this.jobs.get(text(args.operationId)),
          "OPERATION_NOT_FOUND",
          "Unknown or expired operation",
        );
        return { operationId: args.operationId, ...job };
      }
      const previous = this.jobs.get(operationId);
      if (previous) {
        check(
          previous.requestHash === requestHash,
          "OPERATION_ID_REUSED",
          "Operation ID belongs to another request",
          { operationId },
        );
        if (previous.status === "completed") {
          return assert(
            previous.result,
            "OPERATION_RESULT_UNAVAILABLE",
            "Completed operation result expired",
          );
        }
        if (previous.status === "failed") {
          const error = assert(
            previous.error,
            "OPERATION_RESULT_UNAVAILABLE",
            "Failed operation error expired",
          );
          throw Object.assign(new Error(error.message), {
            code: error.code,
            details: { ...error.details, operationId },
          });
        }
        throw Object.assign(new Error("Operation is already queued or running; do not repeat it"), {
          code: "OPERATION_PENDING",
          details: { operationId },
        });
      }
      const recovery = this.deps.recovery?.();
      const isRecoveryStatus =
        name === "editor_status" && (!args.topic || ["status", "diagnostics"].includes(args.topic));
      if (recovery && isRecoveryStatus && !args.resultHandle) {
        return { ...metadata(), ...recovery };
      }
      check(
        [...this.jobs.values()].filter((job) => ["queued", "running"].includes(job.status)).length <
          128,
        "QUEUE_FULL",
        "Wait for outstanding operations before submitting more work",
      );
      const job: Job = { status: "queued", requestHash };
      this.jobs.set(operationId, job);
      for (const [id, entry] of this.jobs) {
        if (this.jobs.size <= 128) {
          break;
        }
        if (entry.status === "completed" || entry.status === "failed") {
          this.jobs.delete(id);
        }
      }
      const run = async (): Promise<Mutation> => {
        job.status = "running";
        job.started = new Date().toISOString();
        try {
          if (args.resultHandle) {
            const value = this.deps.results.read(args);
            job.result = this.deps.results.bounded(value);
            job.status = "completed";
            return value;
          }
          const recovery = this.deps.recovery?.();
          if (recovery && isRecoveryStatus) {
            const value = { ...metadata(), ...recovery };
            job.result = this.deps.results.bounded(value);
            job.status = "completed";
            return value;
          }
          check(
            !recovery,
            "EDITOR_RECOVERY_REQUIRED",
            "A native request has an unknown outcome; query editor_status and wait before submitting more work",
            recovery || {},
          );
          const state = await this.deps.state();
          if (args.expectedRevision) {
            check(
              args.expectedRevision === state.revision,
              "REVISION_CONFLICT",
              "Project changed; read current state before writing",
              { revision: state.revision },
            );
          }
          if (
            name !== "editor_status" &&
            name !== "query_assets" &&
            name !== "manage_assets" &&
            !(name === "manage_terrain" && args.action !== "bind") &&
            !(name === "capture_prefab" && ["list", "delete"].includes(args.action || "")) &&
            !(name === "manage_scene" && args.action === "create")
          ) {
            check(state.ready, "EDITOR_NOT_READY", "Open a saved scene or Prefab in Creator");
          }
          let value = await this.deps.run(name, args, state);
          if (isWrite(name, args)) {
            await this.deps.waitAssets();
            const after = await this.deps.state();
            value = {
              ...value,
              operationId,
              revision: after.revision,
              context: after.context,
              stable: after.stable,
              settledAt: after.settledAt,
              revisionBasis: after.revisionBasis,
            };
            const { _image, ...compact } = value;
            job.result = this.deps.results.bounded(compact);
            this.deps.diagnostic({ tool: name, operationId, status: "completed" });
          } else {
            job.result = this.deps.results.bounded(value);
          }
          job.status = "completed";
          return value;
        } catch (value) {
          const error = caught(value);
          job.status = "failed";
          job.error = errorData(error);
          throw error;
        } finally {
          job.finished = new Date().toISOString();
        }
      };
      const pending = this.tail.then(run);
      this.tail = pending.catch(() => {});
      return await pending;
    } catch (value) {
      const error = caught(value);
      error.details = { ...error.details, operationId };
      this.deps.diagnostic({
        tool: name,
        operationId,
        status: "failed",
        code: error.code,
        message: error.message,
      });
      throw error;
    }
  }
}
