import { v } from "convex/values";
import { mutation } from "./_generated/server.js";
import { scheduleDeferredDone } from "./boundaries.js";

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
    return await scheduleDeferredDone(ctx.scheduler, delayMs, {
      executionId: args.executionId,
      deferredName: args.deferredName,
      exit: args.exit ?? null,
    });
  },
});
