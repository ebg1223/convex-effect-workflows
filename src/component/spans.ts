import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server.js";
import { vSpanKind, vSpanStatus } from "../shared/validators.js";
import { generateSpanId, nowTs } from "./utils.js";
import { persistBoundedPayload } from "./payloads.js";
import { MAX_SPAN_ATTR_BYTES } from "../shared/constants.js";

type DbReaderCtx = Pick<QueryCtx, "db">;

async function getSpan(
  ctx: DbReaderCtx,
  executionId: string,
  spanId: string,
) {
  return await ctx.db
    .query("spans")
    .withIndex("by_execution_span", (q) =>
      q.eq("executionId", executionId).eq("spanId", spanId),
    )
    .unique();
}

export const createSpan = mutation({
  args: {
    executionId: v.string(),
    traceId: v.string(),
    spanId: v.optional(v.string()),
    parentSpanId: v.optional(v.string()),
    stepNumber: v.optional(v.number()),
    name: v.string(),
    kind: vSpanKind,
    attempt: v.optional(v.number()),
    input: v.optional(v.any()),
    attributes: v.optional(v.any()),
  },
  returns: v.object({ spanId: v.string(), created: v.boolean() }),
  handler: async (ctx, args) => {
    const spanId = args.spanId ?? generateSpanId();
    const existing = await getSpan(ctx, args.executionId, spanId);
    if (existing) {
      return { spanId, created: false };
    }

    const inputPayload =
      args.input === undefined
        ? { size: 0, ref: undefined, preview: undefined }
        : await persistBoundedPayload(ctx, "spanInput", args.input);

    const attrPayload =
      args.attributes === undefined
        ? undefined
        : await persistBoundedPayload(
            ctx,
            "logData",
            args.attributes,
            MAX_SPAN_ATTR_BYTES,
          );

    await ctx.db.insert("spans", {
      executionId: args.executionId,
      traceId: args.traceId,
      spanId,
      parentSpanId: args.parentSpanId,
      stepNumber: args.stepNumber,
      name: args.name,
      kind: args.kind,
      status: "started",
      startTime: nowTs(),
      attempt: args.attempt,
      attributes: attrPayload?.preview,
      inputRef: inputPayload.ref,
      inputPreview: inputPayload.preview,
      inputSize: inputPayload.size,
    });

    return { spanId, created: true };
  },
});

export const endSpan = mutation({
  args: {
    executionId: v.string(),
    spanId: v.string(),
    output: v.optional(v.any()),
    error: v.optional(v.string()),
    attributes: v.optional(v.any()),
  },
  returns: v.object({ changed: v.boolean() }),
  handler: async (ctx, args) => {
    const span = await getSpan(ctx, args.executionId, args.spanId);
    if (!span) {
      throw new Error(`Span not found: ${args.executionId}/${args.spanId}`);
    }
    if (span.status === "ended") {
      return { changed: false };
    }

    const outputPayload =
      args.output === undefined
        ? { size: undefined, ref: undefined, preview: undefined }
        : await persistBoundedPayload(ctx, "spanOutput", args.output);

    const attrPayload =
      args.attributes === undefined
        ? undefined
        : await persistBoundedPayload(
            ctx,
            "logData",
            args.attributes,
            MAX_SPAN_ATTR_BYTES,
          );

    await ctx.db.patch(span._id, {
      status: "ended",
      endTime: nowTs(),
      outputRef: outputPayload.ref,
      outputPreview: outputPayload.preview,
      outputSize: outputPayload.size,
      attributes: attrPayload?.preview ?? span.attributes,
      error: args.error,
    });
    return { changed: true };
  },
});

export const getExecutionSpan = query({
  args: {
    executionId: v.string(),
    spanId: v.string(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    return await getSpan(ctx, args.executionId, args.spanId);
  },
});

export const listExecutionSpans = query({
  args: {
    executionId: v.string(),
    limit: v.number(),
    afterStartTime: v.optional(v.number()),
    kind: v.optional(vSpanKind),
    status: v.optional(vSpanStatus),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const limit = Math.max(1, Math.min(args.limit, 500));
    let rows = await ctx.db
      .query("spans")
      .withIndex("by_execution_start", (q) => q.eq("executionId", args.executionId))
      .take(limit + 200);

    if (args.afterStartTime !== undefined) {
      rows = rows.filter((row) => row.startTime > args.afterStartTime!);
    }
    if (args.kind) {
      rows = rows.filter((row) => row.kind === args.kind);
    }
    if (args.status) {
      rows = rows.filter((row) => row.status === args.status);
    }

    rows.sort((a, b) => a.startTime - b.startTime);
    const page = rows.slice(0, limit);
    const nextAfterStartTime =
      rows.length > limit ? page[page.length - 1]?.startTime : undefined;

    return { page, nextAfterStartTime };
  },
});

/**
 * Test helper for creating a span with full control over fields including status, startTime, and endTime.
 */
export const internalCreateSpan = mutation({
  args: {
    executionId: v.string(),
    traceId: v.string(),
    spanId: v.optional(v.string()),
    parentSpanId: v.optional(v.string()),
    stepNumber: v.optional(v.number()),
    name: v.string(),
    kind: vSpanKind,
    status: vSpanStatus,
    startTime: v.number(),
    endTime: v.optional(v.number()),
    attempt: v.optional(v.number()),
    input: v.optional(v.any()),
    output: v.optional(v.any()),
    error: v.optional(v.string()),
    attributes: v.optional(v.any()),
  },
  returns: v.object({ spanId: v.string() }),
  handler: async (ctx, args) => {
    const spanId = args.spanId ?? generateSpanId();

    const inputPayload =
      args.input === undefined
        ? { size: 0, ref: undefined, preview: undefined }
        : await persistBoundedPayload(ctx, "spanInput", args.input);

    const outputPayload =
      args.output === undefined
        ? { size: undefined, ref: undefined, preview: undefined }
        : await persistBoundedPayload(ctx, "spanOutput", args.output);

    const attrPayload =
      args.attributes === undefined
        ? undefined
        : await persistBoundedPayload(
            ctx,
            "logData",
            args.attributes,
            MAX_SPAN_ATTR_BYTES,
          );

    await ctx.db.insert("spans", {
      executionId: args.executionId,
      traceId: args.traceId,
      spanId,
      parentSpanId: args.parentSpanId,
      stepNumber: args.stepNumber,
      name: args.name,
      kind: args.kind,
      status: args.status,
      startTime: args.startTime,
      endTime: args.endTime,
      attempt: args.attempt,
      attributes: attrPayload?.preview,
      inputRef: inputPayload.ref,
      inputPreview: inputPayload.preview,
      inputSize: inputPayload.size,
      outputRef: outputPayload.ref,
      outputPreview: outputPayload.preview,
      outputSize: outputPayload.size,
      error: args.error,
    });

    return { spanId };
  },
});