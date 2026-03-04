import * as Activity from "@effect/workflow/Activity";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Workflow from "@effect/workflow/Workflow";
import { componentsGeneric, mutationGeneric, queryGeneric } from "convex/server";
import { v } from "convex/values";
import {
  ConvexWorkflowEngine,
  defineActivityWorker,
  defineWorkflowRunner,
  functionHandleForRunner,
  registerActivity,
} from "../../src/client/index.js";
import type { ComponentApi as EffectWorkflowsComponentApi } from "../../src/component/_generated/component.js";

const mutation = mutationGeneric;
const query = queryGeneric;
const components = componentsGeneric() as {
  effectWorkflows: EffectWorkflowsComponentApi<"effectWorkflows">;
};

const payloadPreviewTruncated = (payloadPreview: unknown): boolean | undefined => {
  if (
    typeof payloadPreview === "object" &&
    payloadPreview !== null &&
    "_truncated" in payloadPreview &&
    typeof (payloadPreview as { _truncated?: unknown })._truncated === "boolean"
  ) {
    return (payloadPreview as { _truncated: boolean })._truncated;
  }
  return undefined;
};

const RetryThenSuccessWorkflow = Workflow.make({
  name: "retryThenSuccessScenario",
  payload: Schema.Struct({ id: Schema.String }),
  success: Schema.Struct({ status: Schema.String, attempts: Schema.Number }),
  error: Schema.String,
  idempotencyKey: (payload) => `retry:${payload.id}`,
});

const SleepThenSuccessWorkflow = Workflow.make({
  name: "sleepThenSuccessScenario",
  payload: Schema.Struct({ id: Schema.String }),
  success: Schema.Struct({ status: Schema.String, sleptMs: Schema.Number }),
  error: Schema.String,
  idempotencyKey: (payload) => `sleep:${payload.id}`,
});

const ForcedFailureWorkflow = Workflow.make({
  name: "forcedFailureScenario",
  payload: Schema.Struct({ id: Schema.String }),
  success: Schema.Struct({ status: Schema.String }),
  error: Schema.String,
  idempotencyKey: (payload) => `fail:${payload.id}`,
});

const RetryExhaustedWorkflow = Workflow.make({
  name: "retryExhaustedScenario",
  payload: Schema.Struct({ id: Schema.String }),
  success: Schema.Struct({ status: Schema.String }),
  error: Schema.String,
  idempotencyKey: (payload) => `retryExhausted:${payload.id}`,
});

const flakyRetryActivity = Activity.make({
  name: "scenarioFlakyRetryActivity",
  success: Schema.Struct({ attempt: Schema.Number }),
  error: Schema.String,
  execute: Effect.gen(function*() {
    const attempt = yield* Activity.CurrentAttempt;
    if (attempt < 2) {
      return yield* Effect.fail(`transient failure on attempt ${attempt}`);
    }
    return { attempt };
  }),
});

const alwaysFailActivity = Activity.make({
  name: "scenarioAlwaysFailActivity",
  success: Schema.Boolean,
  error: Schema.String,
  execute: Effect.fail("forced failure from scenario activity"),
});

const slowSleepActivity = Activity.make({
  name: "scenarioSlowSleepActivity",
  success: Schema.Struct({ sleptMs: Schema.Number }),
  error: Schema.String,
  execute: Effect.sleep("2500 millis").pipe(Effect.as({ sleptMs: 2500 })),
});

registerActivity(flakyRetryActivity);
registerActivity(alwaysFailActivity);
registerActivity(slowSleepActivity);

export const activityWorker = defineActivityWorker();

const executeRetryThenSuccess = (_payload: { id: string }) =>
  Effect.gen(function*() {
    const result = yield* flakyRetryActivity.pipe(Activity.retry({ times: 3 }));
    return {
      status: "recovered",
      attempts: result.attempt,
    };
  });

const executeSleepThenSuccess = (_payload: { id: string }) =>
  Effect.gen(function*() {
    const result = yield* slowSleepActivity;
    return {
      status: "slept",
      sleptMs: result.sleptMs,
    };
  });

const executeForcedFailure = (_payload: { id: string }) =>
  Effect.gen(function*() {
    // This intentionally fails to validate failure-path behavior.
    yield* alwaysFailActivity;
    return { status: "unexpected" };
  });

const executeRetryExhausted = (_payload: { id: string }) =>
  Effect.gen(function*() {
    // This always fails, even after retries, to validate retry-exhaustion behavior.
    yield* alwaysFailActivity.pipe(Activity.retry({ times: 2 }));
    return { status: "unexpected" };
  });

export const retryThenSuccessRunner = defineWorkflowRunner(
  components.effectWorkflows,
  RetryThenSuccessWorkflow,
  executeRetryThenSuccess,
  {
    activityWorker: "scenarioWorkflow:activityWorker",
  },
);

export const sleepThenSuccessRunner = defineWorkflowRunner(
  components.effectWorkflows,
  SleepThenSuccessWorkflow,
  executeSleepThenSuccess,
  {
    activityWorker: "scenarioWorkflow:activityWorker",
  },
);

export const forcedFailureRunner = defineWorkflowRunner(
  components.effectWorkflows,
  ForcedFailureWorkflow,
  executeForcedFailure,
  {
    activityWorker: "scenarioWorkflow:activityWorker",
  },
);

export const retryExhaustedRunner = defineWorkflowRunner(
  components.effectWorkflows,
  RetryExhaustedWorkflow,
  executeRetryExhausted,
  {
    activityWorker: "scenarioWorkflow:activityWorker",
  },
);

export const startRetryThenSuccess = mutation({
  args: { id: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const executionId = await Effect.runPromise(
      RetryThenSuccessWorkflow.executionId({ id: args.id }),
    );
    const runnerHandle = await functionHandleForRunner(
      "scenarioWorkflow:retryThenSuccessRunner",
    );

    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.start(ctx, {
      workflowName: RetryThenSuccessWorkflow.name,
      executionId,
      payload: { id: args.id },
      runner: runnerHandle,
    });
  },
});

export const startSleepThenSuccess = mutation({
  args: {
    id: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const executionId = await Effect.runPromise(
      SleepThenSuccessWorkflow.executionId({ id: args.id }),
    );
    const runnerHandle = await functionHandleForRunner(
      "scenarioWorkflow:sleepThenSuccessRunner",
    );

    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.start(ctx, {
      workflowName: SleepThenSuccessWorkflow.name,
      executionId,
      payload: {
        id: args.id,
      },
      runner: runnerHandle,
    });
  },
});

export const startForcedFailure = mutation({
  args: { id: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const executionId = await Effect.runPromise(
      ForcedFailureWorkflow.executionId({ id: args.id }),
    );
    const runnerHandle = await functionHandleForRunner(
      "scenarioWorkflow:forcedFailureRunner",
    );

    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.start(ctx, {
      workflowName: ForcedFailureWorkflow.name,
      executionId,
      payload: { id: args.id },
      runner: runnerHandle,
    });
  },
});

export const startRetryExhausted = mutation({
  args: { id: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const executionId = await Effect.runPromise(
      RetryExhaustedWorkflow.executionId({ id: args.id }),
    );
    const runnerHandle = await functionHandleForRunner(
      "scenarioWorkflow:retryExhaustedRunner",
    );

    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.start(ctx, {
      workflowName: RetryExhaustedWorkflow.name,
      executionId,
      payload: { id: args.id },
      runner: runnerHandle,
    });
  },
});

export const getScenarioExecution = query({
  args: { executionId: v.string() },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.getExecution(ctx, args.executionId);
  },
});

export const listRetryThenSuccessExecutions = query({
  args: { limit: v.optional(v.number()) },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.listExecutions(ctx, {
      workflowName: RetryThenSuccessWorkflow.name,
      limit: args.limit,
    });
  },
});

export const listSleepThenSuccessExecutions = query({
  args: { limit: v.optional(v.number()) },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.listExecutions(ctx, {
      workflowName: SleepThenSuccessWorkflow.name,
      limit: args.limit,
    });
  },
});

export const listForcedFailureExecutions = query({
  args: { limit: v.optional(v.number()) },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.listExecutions(ctx, {
      workflowName: ForcedFailureWorkflow.name,
      limit: args.limit,
    });
  },
});

export const listRetryExhaustedExecutions = query({
  args: { limit: v.optional(v.number()) },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.listExecutions(ctx, {
      workflowName: RetryExhaustedWorkflow.name,
      limit: args.limit,
    });
  },
});

export const createPayloadBoundaryExecutions = mutation({
  args: {
    baseId: v.string(),
    underSize: v.number(),
    overSize: v.number(),
  },
  returns: v.object({
    underExecutionId: v.string(),
    overExecutionId: v.string(),
    underHasPayloadRef: v.boolean(),
    overHasPayloadRef: v.boolean(),
    underPayloadPreviewTruncated: v.optional(v.boolean()),
    overPayloadPreviewTruncated: v.optional(v.boolean()),
  }),
  handler: async (ctx, args) => {
    const underExecutionId = `${args.baseId}_under`;
    const overExecutionId = `${args.baseId}_over`;

    await ctx.runMutation(components.effectWorkflows.executions.createExecution, {
      workflowName: "payloadBoundaryScenario",
      executionId: underExecutionId,
      payload: {
        blob: "x".repeat(args.underSize),
      },
    });

    await ctx.runMutation(components.effectWorkflows.executions.createExecution, {
      workflowName: "payloadBoundaryScenario",
      executionId: overExecutionId,
      payload: {
        blob: "y".repeat(args.overSize),
      },
    });

    const underExecution = await ctx.runQuery(
      components.effectWorkflows.executions.getExecution,
      {
        executionId: underExecutionId,
      },
    );
    const overExecution = await ctx.runQuery(
      components.effectWorkflows.executions.getExecution,
      {
        executionId: overExecutionId,
      },
    );

    return {
      underExecutionId,
      overExecutionId,
      underHasPayloadRef: underExecution?.payloadRef !== undefined,
      overHasPayloadRef: overExecution?.payloadRef !== undefined,
      underPayloadPreviewTruncated: payloadPreviewTruncated(
        underExecution?.payloadPreview,
      ),
      overPayloadPreviewTruncated: payloadPreviewTruncated(
        overExecution?.payloadPreview,
      ),
    };
  },
});

export const interruptScenarioExecution = mutation({
  args: {
    executionId: v.string(),
    reason: v.optional(v.string()),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.interrupt(ctx, args.executionId, args.reason);
  },
});

export const resumeScenarioExecution = mutation({
  args: {
    executionId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    await engine.resume(ctx, { executionId: args.executionId });
    return null;
  },
});
