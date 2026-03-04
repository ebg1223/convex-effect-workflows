import {
  makeFunctionReference,
  type FunctionHandle,
  type FunctionReference,
  type GenericDataModel,
  type GenericMutationCtx,
} from "convex/server";

type Scheduler = Pick<GenericMutationCtx<GenericDataModel>, "scheduler">["scheduler"];

type PublicMutationRef = FunctionReference<"mutation", "public">;

function publicMutationRef(path: string): PublicMutationRef {
  return makeFunctionReference(path) as PublicMutationRef;
}

export type RunnerTickArgs = {
  executionId: string;
  generation: number;
};

export type PersistedRunnerHandle = FunctionHandle<"mutation", RunnerTickArgs, void>;

export function deserializeRunnerHandle(handle: string): PersistedRunnerHandle {
  return handle as PersistedRunnerHandle;
}

export function scheduleRunnerFanIn(
  scheduler: Scheduler,
  args: RunnerTickArgs,
) {
  return scheduler.runAfter(0, publicMutationRef("runner:run"), args);
}

export function scheduleDeferredDone(
  scheduler: Scheduler,
  delayMs: number,
  args: {
    executionId: string;
    deferredName: string;
    exit: unknown;
  },
) {
  return scheduler.runAfter(delayMs, publicMutationRef("deferreds:deferredDone"), args);
}

export function scheduleCleanupOldExecutions(
  scheduler: Scheduler,
  args: {
    retentionDays: number;
    limit: number;
  },
) {
  return scheduler.runAfter(0, publicMutationRef("cleanup:cleanupOldExecutions"), args);
}
