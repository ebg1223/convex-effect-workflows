import { vResult } from "@convex-dev/workpool";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { mutation } from "./_generated/server.js";
import { nowTs } from "./utils.js";

const vCompletionContext = v.object({
  executionId: v.string(),
  stepNumber: v.number(),
  spanId: v.optional(v.string()),
  generation: v.number(),
});

/**
 * Workpool onComplete handler for activity attempts.
 *
 * Invariants:
 * - idempotent by workId (activityCompletions table)
 * - stale generation callbacks are ignored
 * - step and span completion are terminal/idempotent
 */
export const handleActivityCompletion = mutation({
  args: {
    workId: v.string(),
    context: vCompletionContext,
    result: vResult,
  },
  returns: v.object({
    processed: v.boolean(),
    resumed: v.boolean(),
    stale: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const completion = await ctx.db
      .query("activityCompletions")
      .withIndex("by_work_id", (q) => q.eq("workId", args.workId))
      .unique();
    if (completion) {
      return { processed: false, resumed: false, stale: false };
    }

    await ctx.db.insert("activityCompletions", {
      workId: args.workId,
      executionId: args.context.executionId,
      stepNumber: args.context.stepNumber,
      processedAt: nowTs(),
    });

    const execution = await ctx.db
      .query("executions")
      .withIndex("by_execution_id", (q) =>
        q.eq("executionId", args.context.executionId),
      )
      .unique();
    if (!execution) {
      throw new Error(`Execution not found: ${args.context.executionId}`);
    }

    if (execution.generation !== args.context.generation) {
      await ctx.db.insert("logs", {
        executionId: execution.executionId,
        traceId: execution.traceId,
        spanId: args.context.spanId,
        stepNumber: args.context.stepNumber,
        level: "warn",
        source: "engine",
        message: "Ignoring stale activity completion due to generation mismatch",
        data: {
          callbackGeneration: args.context.generation,
          executionGeneration: execution.generation,
        },
        timestamp: nowTs(),
      });
      return { processed: true, resumed: false, stale: true };
    }

    const step = await ctx.db
      .query("journalSteps")
      .withIndex("by_execution_step", (q) =>
        q
          .eq("executionId", args.context.executionId)
          .eq("stepNumber", args.context.stepNumber),
      )
      .unique();
    if (!step) {
      throw new Error(
        `Journal step not found: ${args.context.executionId}/${args.context.stepNumber}`,
      );
    }

    if (step.state !== "completed" && step.state !== "failed" && step.state !== "canceled") {
      await ctx.db.patch(step._id, {
        state:
          args.result.kind === "success"
            ? "completed"
            : args.result.kind === "failed"
              ? "failed"
              : "canceled",
        runResult:
          args.result.kind === "success"
            ? {
                kind: "success",
                valuePreview: args.result.returnValue,
              }
            : args.result.kind === "failed"
              ? {
                  kind: "failed",
                  error: args.result.error,
                }
              : {
                  kind: "canceled",
                },
        completedAt: nowTs(),
      });
    }

    if (args.context.spanId) {
      const span = await ctx.db
        .query("spans")
        .withIndex("by_execution_span", (q) =>
          q
            .eq("executionId", args.context.executionId)
            .eq("spanId", args.context.spanId!),
        )
        .unique();
      if (span && span.status !== "ended") {
        await ctx.db.patch(span._id, {
          status: "ended",
          endTime: nowTs(),
          outputPreview:
            args.result.kind === "success" ? args.result.returnValue : undefined,
          error: args.result.kind === "failed" ? args.result.error : undefined,
        });
      }
    }

    await ctx.db.insert("logs", {
      executionId: args.context.executionId,
      traceId: execution.traceId,
      spanId: args.context.spanId,
      stepNumber: args.context.stepNumber,
      level: args.result.kind === "failed" ? "error" : "info",
      source: "activity",
      message:
        args.result.kind === "success"
          ? "Activity completed"
          : args.result.kind === "failed"
            ? "Activity failed"
            : "Activity canceled",
      data: args.result,
      timestamp: nowTs(),
    });

    let resumed = false;
    if (
      execution.runnerHandle &&
      execution.status !== "interrupted" &&
      execution.status !== "failed" &&
      execution.status !== "completed"
    ) {
      const runnerRef = makeFunctionReference(
        "runner:run",
      ) as FunctionReference<"mutation", "public">;
      await ctx.scheduler.runAfter(0, runnerRef, {
        executionId: args.context.executionId,
        generation: execution.generation,
      });
      resumed = true;
    }

    return { processed: true, resumed, stale: false };
  },
});
