import { v } from "convex/values";
import { mutation } from "./_generated/server.js";
import { deserializeRunnerHandle } from "./boundaries.js";

/**
 * Fan-in runner trigger for workflow resumption.
 *
 * This mutation centralizes generation/terminal guards and schedules
 * the host-provided runner handle stored on the execution row.
 */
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
