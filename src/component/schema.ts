import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  vDeterminismSignature,
  vExecutionStatus,
  vLogLevel,
  vLogSource,
  vPayloadKind,
  vResultEnvelope,
  vSpanKind,
  vSpanStatus,
  vStepKind,
  vStepState,
} from "../shared/validators.js";

export default defineSchema({
  executions: defineTable({
    workflowName: v.string(),
    executionId: v.string(),
    status: vExecutionStatus,
    generation: v.number(),

    tenantId: v.optional(v.string()),
    parentExecutionId: v.optional(v.string()),

    payloadRef: v.optional(v.id("payloads")),
    payloadPreview: v.optional(v.any()),
    payloadSize: v.number(),

    resultKind: v.optional(v.union(v.literal("success"), v.literal("failure"))),
    resultRef: v.optional(v.id("payloads")),
    resultPreview: v.optional(v.any()),
    error: v.optional(v.string()),

    traceId: v.string(),
    runnerHandle: v.optional(v.string()),
    startedAt: v.number(),
    completedAt: v.optional(v.number()),
    lastResumedAt: v.optional(v.number()),
    lastSuspendedAt: v.optional(v.number()),
  })
    .index("by_execution_id", ["executionId"])
    .index("by_workflow_started", ["workflowName", "startedAt"])
    .index("by_status_started", ["status", "startedAt"])
    .index("by_started", ["startedAt"])
    .index("by_tenant_started", ["tenantId", "startedAt"]),

  journalSteps: defineTable({
    executionId: v.string(),
    stepNumber: v.number(),

    kind: vStepKind,
    name: v.string(),
    signature: vDeterminismSignature,
    state: vStepState,

    attempt: v.optional(v.number()),
    workId: v.optional(v.string()),
    spanId: v.optional(v.string()),

    inputRef: v.optional(v.id("payloads")),
    inputPreview: v.optional(v.any()),
    inputSize: v.number(),

    runResult: v.optional(vResultEnvelope),

    startedAt: v.number(),
    completedAt: v.optional(v.number()),
    resumeToken: v.optional(v.string()),
  })
    .index("by_execution_step", ["executionId", "stepNumber"])
    .index("by_execution_state", ["executionId", "state"])
    .index("by_work_id", ["workId"]),

  activityCompletions: defineTable({
    workId: v.string(),
    executionId: v.string(),
    stepNumber: v.number(),
    processedAt: v.number(),
  }).index("by_work_id", ["workId"]),

  spans: defineTable({
    executionId: v.string(),
    traceId: v.string(),
    spanId: v.string(),
    parentSpanId: v.optional(v.string()),

    stepNumber: v.optional(v.number()),
    name: v.string(),
    kind: vSpanKind,
    status: vSpanStatus,

    startTime: v.number(),
    endTime: v.optional(v.number()),
    attempt: v.optional(v.number()),

    attributes: v.optional(v.any()),

    inputRef: v.optional(v.id("payloads")),
    inputPreview: v.optional(v.any()),
    inputSize: v.optional(v.number()),

    outputRef: v.optional(v.id("payloads")),
    outputPreview: v.optional(v.any()),
    outputSize: v.optional(v.number()),

    error: v.optional(v.string()),
  })
    .index("by_execution_start", ["executionId", "startTime"])
    .index("by_trace_start", ["traceId", "startTime"])
    .index("by_execution_span", ["executionId", "spanId"]),

  logs: defineTable({
    executionId: v.string(),
    traceId: v.optional(v.string()),
    spanId: v.optional(v.string()),
    stepNumber: v.optional(v.number()),

    level: vLogLevel,
    message: v.string(),
    data: v.optional(v.any()),
    source: vLogSource,

    timestamp: v.number(),
  })
    .index("by_execution_time", ["executionId", "timestamp"])
    .index("by_span_time", ["spanId", "timestamp"])
    .index("by_level_time", ["level", "timestamp"]),

  deferreds: defineTable({
    executionId: v.string(),
    deferredName: v.string(),

    completed: v.boolean(),
    exitRef: v.optional(v.id("payloads")),
    exitPreview: v.optional(v.any()),
    completedAt: v.optional(v.number()),
  }).index("by_execution_name", ["executionId", "deferredName"]),

  payloads: defineTable({
    kind: vPayloadKind,
    data: v.any(),
    size: v.number(),
    createdAt: v.number(),
  }).index("by_created", ["createdAt"]),

  config: defineTable({
    key: v.string(),
    maxInlineBytes: v.optional(v.number()),
    maxLogDataBytes: v.optional(v.number()),
    maxSpanAttrBytes: v.optional(v.number()),
    retentionDays: v.optional(v.number()),
    defaultLogLevel: v.optional(vLogLevel),
  }).index("by_key", ["key"]),
});
