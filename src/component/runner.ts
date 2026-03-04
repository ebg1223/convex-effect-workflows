import { Workpool, vLogLevel, vRetryBehavior } from "@convex-dev/workpool";
import type { ComponentApi as WorkpoolComponentApi } from "@convex-dev/workpool/_generated/component.js";
import { componentsGeneric, makeFunctionReference, type FunctionHandle } from "convex/server";
import { v } from "convex/values";
import { mutation } from "./_generated/server.js";
import { deserializeRunnerHandle } from "./boundaries.js";

/**
 * Fan-in runner trigger for workflow resumption.
 *
 * This mutation centralizes generation/terminal guards and schedules
 * the host-provided runner handle stored on the execution row.
 */
const components = componentsGeneric() as unknown as {
  workpool: WorkpoolComponentApi<"workpool">;
};

const vWorkpoolOptions = v.optional(
  v.object({
    maxParallelism: v.optional(v.number()),
    logLevel: v.optional(vLogLevel),
    defaultRetryBehavior: v.optional(vRetryBehavior),
    retryActionsByDefault: v.optional(v.boolean()),
  }),
);

export const run = mutation({
  args: {
    executionId: v.string(),
    generation: v.number(),
  },
  returns: v.object({
    enqueued: v.boolean(),
    reason: v.optional(v.string()),
  }),
  handler: async (ctx, args) => {
    const execution = await ctx.db
      .query("executions")
      .withIndex("by_execution_id", (q) => q.eq("executionId", args.executionId))
      .unique();

    if (!execution) {
      return { enqueued: false, reason: "execution_not_found" };
    }

    if (args.generation < execution.generation) {
      return { enqueued: false, reason: "stale_generation" };
    }

    if (
      execution.status === "completed" ||
      execution.status === "failed" ||
      execution.status === "interrupted"
    ) {
      return { enqueued: false, reason: "terminal_execution" };
    }

    if (!execution.runnerHandle) {
      return { enqueued: false, reason: "runner_handle_missing" };
    }

    await ctx.scheduler.runAfter(
      0,
      deserializeRunnerHandle(execution.runnerHandle),
      {
        executionId: execution.executionId,
        generation: execution.generation,
      },
    );

    return { enqueued: true };
  },
});

export const enqueueActivity = mutation({
  args: {
    executionId: v.string(),
    generation: v.number(),
    workflowName: v.string(),
    activityName: v.string(),
    attempt: v.number(),
    stepNumber: v.number(),
    spanId: v.optional(v.string()),
    activityWorkerHandle: v.string(),
    workpoolOptions: vWorkpoolOptions,
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const workpool = new Workpool(components.workpool, args.workpoolOptions ?? {});
    const activityHandle = args.activityWorkerHandle as FunctionHandle<
      "action",
      {
        workflowName: string;
        activityName: string;
        executionId: string;
        attempt: number;
      },
      unknown
    >;

    return await workpool.enqueueAction(
      ctx,
      activityHandle,
      {
        workflowName: args.workflowName,
        activityName: args.activityName,
        executionId: args.executionId,
        attempt: args.attempt,
      },
      {
        retry: false,
        onComplete: makeFunctionReference("onComplete:handleActivityCompletion"),
        context: {
          executionId: args.executionId,
          stepNumber: args.stepNumber,
          spanId: args.spanId,
          generation: args.generation,
        },
      },
    );
  },
});
