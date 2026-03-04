import { v } from "convex/values";
import { mutation, query } from "./_generated/server.js";
import { nowTs } from "./utils.js";

export const completionExists = query({
  args: { workId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { workId }) => {
    const row = await ctx.db
      .query("activityCompletions")
      .withIndex("by_work_id", (q) => q.eq("workId", workId))
      .unique();
    return !!row;
  },
});

export const getActivityCompletion = query({
  args: { workId: v.string() },
  returns: v.nullable(v.any()),
  handler: async (ctx, { workId }) => {
    const row = await ctx.db
      .query("activityCompletions")
      .withIndex("by_work_id", (q) => q.eq("workId", workId))
      .unique();
    return row ?? null;
  },
});

export const recordCompletion = mutation({
  args: {
    workId: v.string(),
    executionId: v.string(),
    stepNumber: v.number(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("activityCompletions")
      .withIndex("by_work_id", (q) => q.eq("workId", args.workId))
      .unique();
    if (existing) {
      return false;
    }
    await ctx.db.insert("activityCompletions", {
      workId: args.workId,
      executionId: args.executionId,
      stepNumber: args.stepNumber,
      processedAt: nowTs(),
    });
    return true;
  },
});

/**
 * Test helper for creating activity completion records.
 */
export const internalCreateActivityCompletion = mutation({
  args: {
    workId: v.string(),
    executionId: v.string(),
    stepNumber: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.insert("activityCompletions", {
      workId: args.workId,
      executionId: args.executionId,
      stepNumber: args.stepNumber,
      processedAt: nowTs(),
    });
    return null;
  },
});
