import { v, type Infer } from "convex/values";

export const vExecutionStatus = v.union(
  v.literal("pending"),
  v.literal("running"),
  v.literal("suspended"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("interrupted"),
);
export type ExecutionStatus = Infer<typeof vExecutionStatus>;

export const vStepKind = v.union(
  v.literal("activity"),
  v.literal("deferred"),
  v.literal("clock"),
  v.literal("nestedWorkflow"),
  v.literal("system"),
);
export type StepKind = Infer<typeof vStepKind>;

export const vStepState = v.union(
  v.literal("started"),
  v.literal("suspended"),
  v.literal("completed"),
  v.literal("failed"),
  v.literal("canceled"),
);
export type StepState = Infer<typeof vStepState>;

// valuePreview intentionally remains v.any(): previews can be raw inline values
// or truncated preview envelopes for arbitrary user payloads.
export const vResultEnvelope = v.union(
  v.object({
    kind: v.literal("success"),
    valueRef: v.optional(v.id("payloads")),
    valuePreview: v.optional(v.any()),
  }),
  v.object({
    kind: v.literal("failed"),
    error: v.string(),
    valueRef: v.optional(v.id("payloads")),
    valuePreview: v.optional(v.any()),
  }),
  v.object({ kind: v.literal("canceled") }),
);
export type ResultEnvelope = Infer<typeof vResultEnvelope>;

export const vDeterminismSignature = v.object({
  kind: vStepKind,
  opName: v.string(),
  attempt: v.optional(v.number()),
  scheduleMeta: v.optional(v.any()),
  schemaVersion: v.optional(v.number()),
});
export type DeterminismSignature = Infer<typeof vDeterminismSignature>;

export const vSpanKind = v.union(
  v.literal("workflow"),
  v.literal("activity"),
  v.literal("deferred"),
  v.literal("clock"),
  v.literal("system"),
);
export type SpanKind = Infer<typeof vSpanKind>;

export const vSpanStatus = v.union(v.literal("started"), v.literal("ended"));
export type SpanStatus = Infer<typeof vSpanStatus>;

export const vLogLevel = v.union(
  v.literal("debug"),
  v.literal("info"),
  v.literal("warn"),
  v.literal("error"),
);
export type LogLevel = Infer<typeof vLogLevel>;

export const vLogSource = v.union(
  v.literal("workflow"),
  v.literal("activity"),
  v.literal("engine"),
  v.literal("system"),
);
export type LogSource = Infer<typeof vLogSource>;

export const vSortOrder = v.union(v.literal("asc"), v.literal("desc"));
export type SortOrder = Infer<typeof vSortOrder>;

export const vPayloadKind = v.union(
  v.literal("executionPayload"),
  v.literal("stepInput"),
  v.literal("stepOutput"),
  v.literal("deferredExit"),
  v.literal("spanInput"),
  v.literal("spanOutput"),
  v.literal("logData"),
);
export type PayloadKind = Infer<typeof vPayloadKind>;
