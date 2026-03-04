import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { mutation, type MutationCtx } from "./_generated/server.js";
import type { Doc, Id } from "./_generated/dataModel.js";
import { DEFAULT_RETENTION_DAYS } from "../shared/constants.js";

const TERMINAL_STATUSES = ["completed", "failed", "interrupted"] as const;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function assertPositiveInteger(value: number | undefined, field: string) {
  if (value === undefined) {
    return;
  }
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${field} must be a positive integer`);
  }
}

async function resolveRetentionDays(
  ctx: MutationCtx,
  requestedRetentionDays: number | undefined,
): Promise<number> {
  if (requestedRetentionDays !== undefined) {
    return requestedRetentionDays;
  }

  const config = await ctx.db
    .query("config")
    .withIndex("by_key", (q) => q.eq("key", "default"))
    .unique();

  return config?.retentionDays ?? DEFAULT_RETENTION_DAYS;
}

async function collectOldTerminalExecutions(
  ctx: MutationCtx,
  cutoffTimestamp: number,
  fetchLimit: number,
): Promise<Array<Doc<"executions">>> {
  const collected: Array<Doc<"executions">> = [];

  for (const status of TERMINAL_STATUSES) {
    if (collected.length >= fetchLimit) {
      break;
    }

    const remaining = fetchLimit - collected.length;
    const rows = await ctx.db
      .query("executions")
      .withIndex("by_status_started", (q) =>
        q.eq("status", status).lt("startedAt", cutoffTimestamp),
      )
      .take(remaining);

    collected.push(...rows);
  }

  collected.sort((a, b) => a.startedAt - b.startedAt);
  return collected;
}

function collectExecutionPayloadRefs(
  execution: Doc<"executions">,
  payloadIds: Set<Id<"payloads">>,
) {
  if (execution.payloadRef) {
    payloadIds.add(execution.payloadRef);
  }
  if (execution.resultRef) {
    payloadIds.add(execution.resultRef);
  }
}

function collectJournalPayloadRefs(
  step: Doc<"journalSteps">,
  payloadIds: Set<Id<"payloads">>,
) {
  if (step.inputRef) {
    payloadIds.add(step.inputRef);
  }
  if (step.runResult && step.runResult.kind !== "canceled" && step.runResult.valueRef) {
    payloadIds.add(step.runResult.valueRef);
  }
}

function collectSpanPayloadRefs(
  span: Doc<"spans">,
  payloadIds: Set<Id<"payloads">>,
) {
  if (span.inputRef) {
    payloadIds.add(span.inputRef);
  }
  if (span.outputRef) {
    payloadIds.add(span.outputRef);
  }
}

function collectDeferredPayloadRefs(
  deferred: Doc<"deferreds">,
  payloadIds: Set<Id<"payloads">>,
) {
  if (deferred.exitRef) {
    payloadIds.add(deferred.exitRef);
  }
}

async function deleteExecutionArtifacts(ctx: MutationCtx, execution: Doc<"executions">) {
  const payloadIds = new Set<Id<"payloads">>();
  const workIds = new Set<string>();

  collectExecutionPayloadRefs(execution, payloadIds);

  const journalSteps = await ctx.db
    .query("journalSteps")
    .withIndex("by_execution_step", (q) => q.eq("executionId", execution.executionId))
    .collect();

  for (const step of journalSteps) {
    collectJournalPayloadRefs(step, payloadIds);
    if (step.workId) {
      workIds.add(step.workId);
    }
    await ctx.db.delete(step._id);
  }

  for (const workId of workIds) {
    const completion = await ctx.db
      .query("activityCompletions")
      .withIndex("by_work_id", (q) => q.eq("workId", workId))
      .unique();
    if (completion) {
      await ctx.db.delete(completion._id);
    }
  }

  const spans = await ctx.db
    .query("spans")
    .withIndex("by_execution_start", (q) => q.eq("executionId", execution.executionId))
    .collect();

  for (const span of spans) {
    collectSpanPayloadRefs(span, payloadIds);
    await ctx.db.delete(span._id);
  }

  const logs = await ctx.db
    .query("logs")
    .withIndex("by_execution_time", (q) => q.eq("executionId", execution.executionId))
    .collect();

  for (const log of logs) {
    await ctx.db.delete(log._id);
  }

  const deferreds = await ctx.db
    .query("deferreds")
    .withIndex("by_execution_name", (q) => q.eq("executionId", execution.executionId))
    .collect();

  for (const deferred of deferreds) {
    collectDeferredPayloadRefs(deferred, payloadIds);
    await ctx.db.delete(deferred._id);
  }

  for (const payloadId of payloadIds) {
    const payload = await ctx.db.get(payloadId);
    if (payload) {
      await ctx.db.delete(payload._id);
    }
  }

  await ctx.db.delete(execution._id);
}

/**
 * Delete old terminal executions and all associated observability/state records.
 */
export const cleanupOldExecutions = mutation({
  args: {
    retentionDays: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  returns: v.object({
    deletedCount: v.number(),
    hasMore: v.boolean(),
  }),
  handler: async (ctx, args) => {
    assertPositiveInteger(args.retentionDays, "retentionDays");
    assertPositiveInteger(args.limit, "limit");

    const retentionDays = await resolveRetentionDays(ctx, args.retentionDays);
    const limit = clamp(args.limit ?? 50, 1, 200);
    const cutoffTimestamp = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

    const fetched = await collectOldTerminalExecutions(ctx, cutoffTimestamp, limit + 1);
    const targets = fetched.slice(0, limit);
    const hasMore = fetched.length > limit;

    for (const execution of targets) {
      await deleteExecutionArtifacts(ctx, execution);
    }

    if (hasMore) {
      const cleanupRef = makeFunctionReference(
        "cleanup:cleanupOldExecutions",
      ) as FunctionReference<"mutation", "public">;
      await ctx.scheduler.runAfter(0, cleanupRef, {
        retentionDays,
        limit,
      });
    }

    return {
      deletedCount: targets.length,
      hasMore,
    };
  },
});
