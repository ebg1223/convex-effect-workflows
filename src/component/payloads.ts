import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server.js";
import {
  MAX_INLINE_PAYLOAD_BYTES,
  MAX_PREVIEW_STRING_BYTES,
} from "../shared/constants.js";
import { valueSize, toPreview, nowTs } from "./utils.js";
import type { Doc, Id } from "./_generated/dataModel.js";
import { vPayloadKind } from "../shared/validators.js";

type PayloadRef = {
  size: number;
  ref: Id<"payloads"> | undefined;
  preview: unknown;
};

type DbReaderCtx = Pick<QueryCtx, "db">;

export async function persistBoundedPayload(
  ctx: MutationCtx,
  kind: Doc<"payloads">["kind"],
  value: unknown,
  inlineLimit = MAX_INLINE_PAYLOAD_BYTES,
): Promise<PayloadRef> {
  const size = valueSize(value);
  if (size <= inlineLimit) {
    return { size, ref: undefined, preview: value };
  }
  const ref = await ctx.db.insert("payloads", {
    kind,
    data: value,
    size,
    createdAt: nowTs(),
  });
  return {
    size,
    ref,
    preview: toPreview(value, MAX_PREVIEW_STRING_BYTES),
  };
}

export async function hydratePayload<T>(
  ctx: DbReaderCtx,
  ref: Id<"payloads"> | undefined,
  preview: T,
): Promise<T> {
  if (!ref) {
    return preview;
  }

  const payload = await ctx.db.get(ref);
  if (!payload || !("data" in payload)) {
    return preview;
  }

  // Boundary note: payload rows store opaque user values. This helper trusts
  // caller context for T and falls back to preview when offloaded data is missing.
  return payload.data as T;
}

export const getPayload = query({
  args: { payloadId: v.id("payloads") },
  returns: v.any(),
  handler: async (ctx, { payloadId }) => {
    return await ctx.db.get(payloadId);
  },
});

export const createPayload = mutation({
  args: {
    kind: vPayloadKind,
    data: v.any(),
  },
  returns: v.id("payloads"),
  handler: async (ctx, { kind, data }) => {
    return await ctx.db.insert("payloads", {
      kind,
      data,
      size: valueSize(data),
      createdAt: nowTs(),
    });
  },
});
