import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server.js";
import { nowTs, generateTraceId } from "./utils.js";
import { persistBoundedPayload } from "./payloads.js";
import { vExecutionStatus } from "../shared/validators.js";
import type { Doc } from "./_generated/dataModel.js";

type DbReaderCtx = Pick<QueryCtx, "db">;

async function getExecutionByExecutionId(
  ctx: DbReaderCtx,
  executionId: string,
) {
  return await ctx.db
    .query("executions")
    .withIndex("by_execution_id", (q) => q.eq("executionId", executionId))
    .unique();
}

export async function mustGetExecution(
  ctx: DbReaderCtx,
  executionId: string,
): Promise<Doc<"executions">> {
  const execution = await getExecutionByExecutionId(ctx, executionId);
  if (!execution) {
    throw new Error(`Execution not found: ${executionId}`);
  }
  return execution;
}

export const createExecution = mutation({
  args: {
    workflowName: v.string(),
    executionId: v.string(),
    payload: v.any(),
    tenantId: v.optional(v.string()),
    parentExecutionId: v.optional(v.string()),
    traceId: v.optional(v.string()),
    runnerHandle: v.optional(v.string()),
  },
  returns: v.object({
    created: v.boolean(),
    executionId: v.id("executions"),
  }),
  handler: async (ctx, args) => {
    const existing = await getExecutionByExecutionId(ctx, args.executionId);
    if (existing) {
      return { created: false, executionId: existing._id };
    }

    const payload = await persistBoundedPayload(
      ctx,
      "executionPayload",
      args.payload,
    );

    const id = await ctx.db.insert("executions", {
      workflowName: args.workflowName,
      executionId: args.executionId,
      status: "pending",
      generation: 0,
      tenantId: args.tenantId,
      parentExecutionId: args.parentExecutionId,
      payloadRef: payload.ref,
      payloadPreview: payload.preview,
      payloadSize: payload.size,
      traceId: args.traceId ?? generateTraceId(),
      runnerHandle: args.runnerHandle,
      startedAt: nowTs(),
    });

    return { created: true, executionId: id };
  },
});

export const setExecutionRunning = mutation({
  args: {
    executionId: v.string(),
    generation: v.number(),
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, { executionId, generation }) => {
    const execution = await mustGetExecution(ctx, executionId);
    if (execution.generation !== generation) {
      return { changed: false };
    }
    if (
      execution.status === "completed" ||
      execution.status === "failed" ||
      execution.status === "interrupted"
    ) {
      return { changed: false };
    }
    await ctx.db.patch(execution._id, {
      status: "running",
      lastResumedAt: nowTs(),
    });
    return { changed: true };
  },
});

export const setExecutionSuspended = mutation({
  args: {
    executionId: v.string(),
    generation: v.number(),
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, { executionId, generation }) => {
    const execution = await mustGetExecution(ctx, executionId);
    if (execution.generation !== generation) {
      return { changed: false };
    }
    if (
      execution.status === "completed" ||
      execution.status === "failed" ||
      execution.status === "interrupted"
    ) {
      return { changed: false };
    }
    await ctx.db.patch(execution._id, {
      status: "suspended",
      lastSuspendedAt: nowTs(),
    });
    return { changed: true };
  },
});

export const completeExecution = mutation({
  args: {
    executionId: v.string(),
    generation: v.number(),
    kind: v.union(v.literal("success"), v.literal("failure")),
    result: v.optional(v.any()),
    error: v.optional(v.string()),
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args) => {
    const execution = await mustGetExecution(ctx, args.executionId);
    if (execution.generation !== args.generation) {
      return { changed: false };
    }
    if (
      execution.status === "completed" ||
      execution.status === "failed" ||
      execution.status === "interrupted"
    ) {
      return { changed: false };
    }

    let resultRef = execution.resultRef;
    let resultPreview = execution.resultPreview;
    if (args.result !== undefined) {
      const resultPayload = await persistBoundedPayload(
        ctx,
        "stepOutput",
        args.result,
      );
      resultRef = resultPayload.ref;
      resultPreview = resultPayload.preview;
    }

    await ctx.db.patch(execution._id, {
      status: args.kind === "success" ? "completed" : "failed",
      resultKind: args.kind,
      resultRef,
      resultPreview,
      error: args.error,
      completedAt: nowTs(),
    });
    return { changed: true };
  },
});

export const interruptExecution = mutation({
  args: {
    executionId: v.string(),
    reason: v.optional(v.string()),
  },
  returns: v.object({ generation: v.number() }),
  handler: async (ctx, { executionId, reason }) => {
    const execution = await mustGetExecution(ctx, executionId);
    if (
      execution.status === "completed" ||
      execution.status === "failed" ||
      execution.status === "interrupted"
    ) {
      return { generation: execution.generation };
    }

    const generation = execution.generation + 1;
    await ctx.db.patch(execution._id, {
      status: "interrupted",
      generation,
      error: reason ?? "Interrupted",
      completedAt: nowTs(),
    });
    return { generation };
  },
});

export const getExecution = query({
  args: {
    executionId: v.string(),
  },
  returns: v.any(),
  handler: async (ctx, { executionId }) => {
    return await getExecutionByExecutionId(ctx, executionId);
  },
});

/**
 * Test helper for patching execution startedAt (simulates old executions).
 */
export const internalPatchExecution = mutation({
  args: {
    executionId: v.string(),
    startedAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { executionId, startedAt }) => {
    const execution = await mustGetExecution(ctx, executionId);
    await ctx.db.patch(execution._id, { startedAt });
    return null;
  },
});
