import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { internalActionGeneric } from "convex/server";
import { v } from "convex/values";
import { WorkflowInstance } from "@effect/workflow/WorkflowEngine";
import * as Activity from "@effect/workflow/Activity";
import { getActivity, getWorkflow } from "./registry.js";

export const activityWorkerArgs = {
  workflowName: v.string(),
  activityName: v.string(),
  executionId: v.string(),
  attempt: v.number(),
};

export async function runRegisteredActivity(args: {
  workflowName: string;
  activityName: string;
  executionId: string;
  attempt: number;
}) {
  const workflowEntry = getWorkflow(args.workflowName);
  if (!workflowEntry) {
    throw new Error(`Workflow not registered: ${args.workflowName}`);
  }
  const activity = getActivity(args.activityName);
  if (!activity) {
    throw new Error(`Activity not registered: ${args.activityName}`);
  }

  const instance = WorkflowInstance.initial(
    workflowEntry.workflow,
    args.executionId,
  );

  const exit = await Effect.runPromiseExit(
    activity.executeEncoded.pipe(
      Effect.provideService(WorkflowInstance, instance),
      Effect.provideService(Activity.CurrentAttempt as never, args.attempt),
    ),
  );

  if (Exit.isSuccess(exit)) {
    return exit.value;
  }

  throw new Error(String(exit.cause));
}

/**
 * Create an app-local internal action worker that can execute registered activities.
 */
export function defineActivityWorker() {
  return internalActionGeneric({
    args: activityWorkerArgs,
    handler: async (_ctx, args) => {
      return await runRegisteredActivity(args);
    },
  });
}

export type ActivityWorkerReference = ReturnType<typeof defineActivityWorker>;
