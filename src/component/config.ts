import { v } from "convex/values";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import {
  MAX_INLINE_PAYLOAD_BYTES,
  MAX_LOG_DATA_BYTES,
  MAX_SPAN_ATTR_BYTES,
  DEFAULT_RETENTION_DAYS,
} from "../shared/constants.js";
import { vLogLevel } from "../shared/validators.js";
import type { LogLevel } from "../shared/validators.js";
import type { Doc } from "./_generated/dataModel.js";

type ConfigDoc = Doc<"config">;

type ResolvedConfig = {
  maxInlineBytes: number;
  maxLogDataBytes: number;
  maxSpanAttrBytes: number;
  retentionDays: number;
  defaultLogLevel: LogLevel;
};

const DEFAULT_CONFIG: ResolvedConfig = {
  maxInlineBytes: MAX_INLINE_PAYLOAD_BYTES,
  maxLogDataBytes: MAX_LOG_DATA_BYTES,
  maxSpanAttrBytes: MAX_SPAN_ATTR_BYTES,
  retentionDays: DEFAULT_RETENTION_DAYS,
  defaultLogLevel: "info",
};

function validatePositiveInteger(
  value: number | undefined | null,
  fieldName: string,
): void {
  if (value !== undefined && value !== null) {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`${fieldName} must be a positive integer`);
    }
  }
}

type DbReaderCtx = Pick<QueryCtx, "db"> | Pick<MutationCtx, "db">;

async function getConfigDoc(ctx: DbReaderCtx): Promise<ConfigDoc | null> {
  return await ctx.db
    .query("config")
    .withIndex("by_key", (q) => q.eq("key", "default"))
    .unique();
}

function resolveConfig(doc: ConfigDoc | null): ResolvedConfig {
  if (!doc) {
    return { ...DEFAULT_CONFIG };
  }
  return {
    maxInlineBytes: doc.maxInlineBytes ?? DEFAULT_CONFIG.maxInlineBytes,
    maxLogDataBytes: doc.maxLogDataBytes ?? DEFAULT_CONFIG.maxLogDataBytes,
    maxSpanAttrBytes: doc.maxSpanAttrBytes ?? DEFAULT_CONFIG.maxSpanAttrBytes,
    retentionDays: doc.retentionDays ?? DEFAULT_CONFIG.retentionDays,
    defaultLogLevel: doc.defaultLogLevel ?? DEFAULT_CONFIG.defaultLogLevel,
  };
}

/**
 * Get the resolved configuration with defaults applied.
 */
export const getConfig = query({
  args: {},
  returns: v.object({
    maxInlineBytes: v.number(),
    maxLogDataBytes: v.number(),
    maxSpanAttrBytes: v.number(),
    retentionDays: v.number(),
    defaultLogLevel: vLogLevel,
  }),
  handler: async (ctx) => {
    const doc = await getConfigDoc(ctx);
    return resolveConfig(doc);
  },
});

/**
 * Set configuration via partial update merge/upsert.
 * All numeric values must be positive integers if provided.
 */
export const setConfig = mutation({
  args: {
    maxInlineBytes: v.optional(v.number()),
    maxLogDataBytes: v.optional(v.number()),
    maxSpanAttrBytes: v.optional(v.number()),
    retentionDays: v.optional(v.number()),
    defaultLogLevel: v.optional(vLogLevel),
  },
  returns: v.object({
    maxInlineBytes: v.number(),
    maxLogDataBytes: v.number(),
    maxSpanAttrBytes: v.number(),
    retentionDays: v.number(),
    defaultLogLevel: vLogLevel,
  }),
  handler: async (ctx, args) => {
    validatePositiveInteger(args.maxInlineBytes, "maxInlineBytes");
    validatePositiveInteger(args.maxLogDataBytes, "maxLogDataBytes");
    validatePositiveInteger(args.maxSpanAttrBytes, "maxSpanAttrBytes");
    validatePositiveInteger(args.retentionDays, "retentionDays");

    const existing = await getConfigDoc(ctx);

    const patch: Partial<ConfigDoc> = {};
    if (args.maxInlineBytes !== undefined) {
      patch.maxInlineBytes = args.maxInlineBytes;
    }
    if (args.maxLogDataBytes !== undefined) {
      patch.maxLogDataBytes = args.maxLogDataBytes;
    }
    if (args.maxSpanAttrBytes !== undefined) {
      patch.maxSpanAttrBytes = args.maxSpanAttrBytes;
    }
    if (args.retentionDays !== undefined) {
      patch.retentionDays = args.retentionDays;
    }
    if (args.defaultLogLevel !== undefined) {
      patch.defaultLogLevel = args.defaultLogLevel;
    }

    if (existing) {
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch(existing._id, patch);
      }
    } else {
      await ctx.db.insert("config", {
        key: "default",
        ...patch,
      });
    }

    const updated = await getConfigDoc(ctx);
    return resolveConfig(updated);
  },
});