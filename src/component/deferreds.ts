import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server.js";
import { persistBoundedPayload, hydratePayload } from "./payloads.js";
import { nowTs } from "./utils.js";

type DbReaderCtx = Pick<QueryCtx, "db">;

async function getDeferredRow(
  ctx: DbReaderCtx,
  executionId: string,
  deferredName: string,
) {
  return await ctx.db
    .query("deferreds")
    .withIndex("by_execution_name", (q) =>
      q.eq("executionId", executionId).eq("deferredName", deferredName),
    )
    .unique();
}

export const deferredResult = query({
  args: {
    executionId: v.string(),
    deferredName: v.string(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const deferred = await getDeferredRow(ctx, args.executionId, args.deferredName);
    if (!deferred || !deferred.completed) {
      return undefined;
    }
    return await hydratePayload(ctx, deferred.exitRef, deferred.exitPreview);
  },
});

export const deferredDone = mutation({
  args: {
    executionId: v.string(),
    deferredName: v.string(),
    exit: v.any(),
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args) => {
    const existing = await getDeferredRow(ctx, args.executionId, args.deferredName);
    if (existing?.completed) {
      return { changed: false };
    }

    const exitPayload = await persistBoundedPayload(ctx, "deferredExit", args.exit);

    if (existing) {
      await ctx.db.patch(existing._id, {
        completed: true,
        completedAt: nowTs(),
        exitRef: exitPayload.ref,
        exitPreview: exitPayload.preview,
      });
    } else {
      await ctx.db.insert("deferreds", {
        executionId: args.executionId,
        deferredName: args.deferredName,
        completed: true,
        completedAt: nowTs(),
        exitRef: exitPayload.ref,
        exitPreview: exitPayload.preview,
      });
    }

    const execution = await ctx.db
      .query("executions")
      .withIndex("by_execution_id", (q) => q.eq("executionId", args.executionId))
      .unique();

    if (
      execution &&
      execution.runnerHandle &&
      execution.status !== "completed" &&
      execution.status !== "failed" &&
      execution.status !== "interrupted"
    ) {
      const runnerRef = makeFunctionReference(
        "runner:run",
      ) as FunctionReference<"mutation", "public">;
      await ctx.scheduler.runAfter(0, runnerRef, {
        executionId: execution.executionId,
        generation: execution.generation,
      });
    }

    return { changed: true };
  },
});

export const registerDeferred = mutation({
  args: {
    executionId: v.string(),
    deferredName: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await getDeferredRow(ctx, args.executionId, args.deferredName);
    if (!existing) {
      await ctx.db.insert("deferreds", {
        executionId: args.executionId,
        deferredName: args.deferredName,
        completed: false,
      });
    }
    return null;
  },
});

/**
 * Test helper for creating a deferred record.
 */
export const createDeferred = mutation({
  args: {
    executionId: v.string(),
    deferredName: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await getDeferredRow(ctx, args.executionId, args.deferredName);
    if (existing) {
      return null;
    }
    await ctx.db.insert("deferreds", {
      executionId: args.executionId,
      deferredName: args.deferredName,
      completed: false,
    });
    return null;
  },
});

/**
 * Test helper for completing a deferred with exit value.
 */
export const completeDeferred = mutation({
  args: {
    executionId: v.string(),
    deferredName: v.string(),
    exit: v.any(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const exitPayload = await persistBoundedPayload(
      ctx,
      "deferredExit",
      args.exit,
    );

    const existing = await getDeferredRow(ctx, args.executionId, args.deferredName);
    if (existing) {
      await ctx.db.patch(existing._id, {
        completed: true,
        completedAt: nowTs(),
        exitRef: exitPayload.ref,
        exitPreview: exitPayload.preview,
      });
    }
    return null;
  },
});
