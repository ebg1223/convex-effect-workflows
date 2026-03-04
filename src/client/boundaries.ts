import type {
  FunctionReference,
  GenericDataModel,
  GenericMutationCtx,
} from "convex/server";
import type { WorkpoolOptions } from "@convex-dev/workpool";
import type { ComponentApi } from "../component/_generated/component.js";
import type { RunnerArgs, RunnerHandle } from "./ConvexWorkflowEngine.js";

type Scheduler = Pick<GenericMutationCtx<GenericDataModel>, "scheduler">["scheduler"];

type MutationRef =
  | FunctionReference<"mutation", "public">
  | FunctionReference<"mutation", "internal">;

function asMutationRef(reference: unknown): MutationRef {
  return reference as MutationRef;
}

type MutationRun = Pick<
  GenericMutationCtx<GenericDataModel>,
  "runMutation"
>["runMutation"];

type ComponentWithActivityEnqueue = ComponentApi & {
  runner: {
    enqueueActivity: MutationRef;
  };
};

export type EnqueueActivityArgs = {
  executionId: string;
  generation: number;
  workflowName: string;
  activityName: string;
  attempt: number;
  stepNumber: number;
  spanId?: string;
  activityWorkerHandle: string;
  workpoolOptions?: WorkpoolOptions;
};

export function serializeRunnerHandle(handle: RunnerHandle): string {
  return handle as unknown as string;
}

export function enqueueActivity(
  runMutation: MutationRun,
  component: ComponentApi,
  args: EnqueueActivityArgs,
) {
  const reference = (component as ComponentWithActivityEnqueue).runner.enqueueActivity;
  return runMutation(asMutationRef(reference), args);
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
