import { v } from "convex/values";
import { mutation, query } from "./_generated/server.js";
import { vLogLevel, vLogSource } from "../shared/validators.js";
import { nowTs } from "./utils.js";
import { persistBoundedPayload } from "./payloads.js";
import { MAX_LOG_DATA_BYTES } from "../shared/constants.js";

export const appendLog = mutation({
  args: {
    executionId: v.string(),
    traceId: v.optional(v.string()),
    spanId: v.optional(v.string()),
    stepNumber: v.optional(v.number()),
    level: vLogLevel,
    message: v.string(),
    source: vLogSource,
    data: v.optional(v.any()),
    timestamp: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const dataPayload =
      args.data === undefined
        ? undefined
        : await persistBoundedPayload(
            ctx,
            "logData",
            args.data,
            MAX_LOG_DATA_BYTES,
          );

    await ctx.db.insert("logs", {
      executionId: args.executionId,
      traceId: args.traceId,
      spanId: args.spanId,
      stepNumber: args.stepNumber,
      level: args.level,
      message: args.message,
      source: args.source,
      data: dataPayload?.preview,
      timestamp: args.timestamp ?? nowTs(),
    });
    return null;
  },
});

export const listExecutionLogs = query({
  args: {
    executionId: v.string(),
    limit: v.number(),
    afterTimestamp: v.optional(v.number()),
    level: v.optional(vLogLevel),
    source: v.optional(vLogSource),
    spanId: v.optional(v.string()),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(args.limit, 500));

    let rows = await ctx.db
      .query("logs")
      .withIndex("by_execution_time", (q) => q.eq("executionId", args.executionId))
      .take(limit + 500);

    if (args.afterTimestamp !== undefined) {
      rows = rows.filter((row) => row.timestamp > args.afterTimestamp!);
    }
    if (args.level) {
      rows = rows.filter((row) => row.level === args.level);
    }
    if (args.source) {
      rows = rows.filter((row) => row.source === args.source);
    }
    if (args.spanId) {
      rows = rows.filter((row) => row.spanId === args.spanId);
    }

    rows.sort((a, b) => a.timestamp - b.timestamp);
    const page = rows.slice(0, limit);
    const nextAfterTimestamp =
      rows.length > limit ? page[page.length - 1]?.timestamp : undefined;

    return { page, nextAfterTimestamp };
  },
});

export const listSpanLogs = query({
  args: {
    spanId: v.string(),
    limit: v.number(),
    afterTimestamp: v.optional(v.number()),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(args.limit, 500));
    let rows = await ctx.db
      .query("logs")
      .withIndex("by_span_time", (q) => q.eq("spanId", args.spanId))
      .take(limit + 200);

    if (args.afterTimestamp !== undefined) {
      rows = rows.filter((row) => row.timestamp > args.afterTimestamp!);
    }

    rows.sort((a, b) => a.timestamp - b.timestamp);
    const page = rows.slice(0, limit);
    const nextAfterTimestamp =
      rows.length > limit ? page[page.length - 1]?.timestamp : undefined;

    return { page, nextAfterTimestamp };
  },
});

/**
 * Test helper for creating a simple log entry.
 */
export const createLog = mutation({
  args: {
    executionId: v.string(),
    traceId: v.optional(v.string()),
    level: v.union(
      v.literal("debug"),
      v.literal("info"),
      v.literal("warn"),
      v.literal("error"),
    ),
    message: v.string(),
    source: v.union(
      v.literal("workflow"),
      v.literal("activity"),
      v.literal("engine"),
      v.literal("system"),
    ),
    timestamp: v.number(),
    spanId: v.optional(v.string()),
    stepNumber: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.insert("logs", {
      executionId: args.executionId,
      traceId: args.traceId,
      spanId: args.spanId,
      stepNumber: args.stepNumber,
      level: args.level,
      message: args.message,
      source: args.source,
      timestamp: args.timestamp,
    });
    return null;
  },
});
