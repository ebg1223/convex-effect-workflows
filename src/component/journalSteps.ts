import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server.js";
import {
  vDeterminismSignature,
  vResultEnvelope,
  vStepKind,
  vStepState,
} from "../shared/validators.js";
import { nowTs } from "./utils.js";
import { persistBoundedPayload } from "./payloads.js";

type DbReaderCtx = Pick<QueryCtx, "db">;

async function getStep(
  ctx: DbReaderCtx,
  executionId: string,
  stepNumber: number,
) {
  return await ctx.db
    .query("journalSteps")
    .withIndex("by_execution_step", (q) =>
      q.eq("executionId", executionId).eq("stepNumber", stepNumber),
    )
    .unique();
}

export const appendJournalStep = mutation({
  args: {
    executionId: v.string(),
    stepNumber: v.number(),
    kind: vStepKind,
    name: v.string(),
    signature: vDeterminismSignature,
    attempt: v.optional(v.number()),
    spanId: v.optional(v.string()),
    input: v.any(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const existing = await getStep(ctx, args.executionId, args.stepNumber);
    if (existing) {
      throw new Error(
        `Duplicate journal step: ${args.executionId}/${args.stepNumber}`,
      );
    }

    const inputPayload = await persistBoundedPayload(ctx, "stepInput", args.input);

    const id = await ctx.db.insert("journalSteps", {
      executionId: args.executionId,
      stepNumber: args.stepNumber,
      kind: args.kind,
      name: args.name,
      signature: args.signature,
      state: "started",
      attempt: args.attempt,
      spanId: args.spanId,
      inputRef: inputPayload.ref,
      inputPreview: inputPayload.preview,
      inputSize: inputPayload.size,
      startedAt: nowTs(),
    });

    return await ctx.db.get(id);
  },
});

export const suspendJournalStep = mutation({
  args: {
    executionId: v.string(),
    stepNumber: v.number(),
    workId: v.string(),
    resumeToken: v.optional(v.string()),
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args) => {
    const step = await getStep(ctx, args.executionId, args.stepNumber);
    if (!step) {
      throw new Error(
        `Journal step not found: ${args.executionId}/${args.stepNumber}`,
      );
    }
    if (step.state === "completed" || step.state === "failed" || step.state === "canceled") {
      return { changed: false };
    }
    await ctx.db.patch(step._id, {
      state: "suspended",
      workId: args.workId,
      resumeToken: args.resumeToken,
    });
    return { changed: true };
  },
});

export const completeJournalStep = mutation({
  args: {
    executionId: v.string(),
    stepNumber: v.number(),
    runResult: vResultEnvelope,
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args) => {
    const step = await getStep(ctx, args.executionId, args.stepNumber);
    if (!step) {
      throw new Error(
        `Journal step not found: ${args.executionId}/${args.stepNumber}`,
      );
    }
    if (step.state === "completed" || step.state === "failed" || step.state === "canceled") {
      return { changed: false };
    }

    let runResult = args.runResult;
    if (runResult.kind !== "canceled" && runResult.valuePreview !== undefined) {
      const outputPayload = await persistBoundedPayload(
        ctx,
        "stepOutput",
        runResult.valuePreview,
      );
      runResult = {
        ...runResult,
        valueRef: outputPayload.ref,
        valuePreview: outputPayload.preview,
      };
    }

    await ctx.db.patch(step._id, {
      state:
        runResult.kind === "success"
          ? "completed"
          : runResult.kind === "failed"
            ? "failed"
            : "canceled",
      runResult,
      completedAt: nowTs(),
    });

    return { changed: true };
  },
});

export const failJournalStep = mutation({
  args: {
    executionId: v.string(),
    stepNumber: v.number(),
    error: v.string(),
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args) => {
    const step = await getStep(ctx, args.executionId, args.stepNumber);
    if (!step) {
      throw new Error(
        `Journal step not found: ${args.executionId}/${args.stepNumber}`,
      );
    }
    if (step.state === "completed" || step.state === "failed" || step.state === "canceled") {
      return { changed: false };
    }
    await ctx.db.patch(step._id, {
      state: "failed",
      runResult: { kind: "failed", error: args.error },
      completedAt: nowTs(),
    });
    return { changed: true };
  },
});

export const getJournalStep = query({
  args: {
    executionId: v.string(),
    stepNumber: v.number(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    return await getStep(ctx, args.executionId, args.stepNumber);
  },
});

/**
 * Validate deterministic replay signature for a specific step.
 * Throws on mismatch to make determinism violations explicit.
 */
export const assertReplayStepSignature = query({
  args: {
    executionId: v.string(),
    stepNumber: v.number(),
    expectedSignature: vDeterminismSignature,
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const step = await getStep(ctx, args.executionId, args.stepNumber);
    if (!step) {
      return null;
    }

    const actual = JSON.stringify(step.signature);
    const expected = JSON.stringify(args.expectedSignature);
    if (actual !== expected) {
      throw new Error(
        `Determinism violation for ${args.executionId}/${args.stepNumber}: expected ${expected}, got ${actual}`,
      );
    }

    return step;
  },
});

export const loadJournalForExecution = query({
  args: {
    executionId: v.string(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("journalSteps")
      .withIndex("by_execution_step", (q) => q.eq("executionId", args.executionId))
      .collect();
    rows.sort((a, b) => a.stepNumber - b.stepNumber);
    return rows;
  },
});

export const listJournalSteps = query({
  args: {
    executionId: v.string(),
    state: v.optional(vStepState),
    limit: v.number(),
    afterStepNumber: v.optional(v.number()),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(args.limit, 500));

    let rows = await ctx.db
      .query("journalSteps")
      .withIndex("by_execution_step", (q) => q.eq("executionId", args.executionId))
      .take(limit + 1);

    if (args.afterStepNumber !== undefined) {
      rows = rows.filter((row) => row.stepNumber > args.afterStepNumber!);
    }
    if (args.state) {
      rows = rows.filter((row) => row.state === args.state);
    }

    const page = rows.slice(0, limit);
    const nextAfterStepNumber =
      rows.length > limit ? page[page.length - 1]?.stepNumber : undefined;

    return { page, nextAfterStepNumber };
  },
});
