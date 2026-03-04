import {
  makeFunctionReference,
  type FunctionReference,
} from "convex/server";
import { v } from "convex/values";
import { mutation } from "./_generated/server.js";

/**
 * Schedule a durable deferred completion wake-up.
 *
 * This models clock scheduling for workflow sleeps.
 */
export const scheduleDeferredWake = mutation({
  args: {
    executionId: v.string(),
    deferredName: v.string(),
    delayMs: v.number(),
    exit: v.optional(v.any()),
  },
  returns: v.id("_scheduled_functions"),
  handler: async (ctx, args) => {
    const delayMs = Math.max(0, args.delayMs);
    const deferredDoneRef = makeFunctionReference(
      "deferreds:deferredDone",
    ) as FunctionReference<"mutation", "public">;
    return await ctx.scheduler.runAfter(delayMs, deferredDoneRef, {
      executionId: args.executionId,
      deferredName: args.deferredName,
      exit: args.exit ?? null,
    });
  },
});
