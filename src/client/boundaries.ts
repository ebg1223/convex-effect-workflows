import type {
  FunctionReference,
  GenericDataModel,
  GenericMutationCtx,
} from "convex/server";
import type { ComponentApi } from "../component/_generated/component.js";
import type { RunnerArgs, RunnerHandle } from "./ConvexWorkflowEngine.js";

type Scheduler = Pick<GenericMutationCtx<GenericDataModel>, "scheduler">["scheduler"];

type MutationRef =
  | FunctionReference<"mutation", "public">
  | FunctionReference<"mutation", "internal">;

function asMutationRef(reference: unknown): MutationRef {
  return reference as MutationRef;
}

export function serializeRunnerHandle(handle: RunnerHandle): string {
  return handle as unknown as string;
}

export function scheduleRunnerFanIn(
  scheduler: Scheduler,
  component: ComponentApi,
  args: RunnerArgs,
) {
  return scheduler.runAfter(0, asMutationRef(component.runner.run), args);
}

export function scheduleDeferredCompletion(
  scheduler: Scheduler,
  component: ComponentApi,
  runAfterMs: number,
  args: {
    executionId: string;
    deferredName: string;
    exit: unknown;
  },
) {
  return scheduler.runAfter(
    runAfterMs,
    asMutationRef(component.deferreds.deferredDone),
    args,
  );
}
