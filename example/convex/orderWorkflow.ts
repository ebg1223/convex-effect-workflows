import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Workflow from "@effect/workflow/Workflow";
import * as Activity from "@effect/workflow/Activity";
import {
  componentsGeneric,
  mutationGeneric,
  queryGeneric,
} from "convex/server";
import { v } from "convex/values";
import {
  ConvexWorkflowEngine,
  defineActivityWorker,
  defineWorkflowRunner,
  registerActivity,
  functionHandleForRunner,
} from "../../src/client/index.js";
import type { ComponentApi as EffectWorkflowsComponentApi } from "../../src/component/_generated/component.js";

const mutation = mutationGeneric;
const query = queryGeneric;
const components = componentsGeneric() as {
  effectWorkflows: EffectWorkflowsComponentApi<"effectWorkflows">;
};

const ProcessOrder = Workflow.make({
  name: "processOrder",
  payload: Schema.Struct({ orderId: Schema.String }),
  success: Schema.Struct({ status: Schema.String }),
  error: Schema.String,
  idempotencyKey: (payload) => payload.orderId,
});

const validateOrder = Activity.make({
  name: "validateOrder",
  success: Schema.Boolean,
  execute: Effect.succeed(true),
});

const billOrder = Activity.make({
  name: "billOrder",
  success: Schema.Struct({ charged: Schema.Boolean }),
  execute: Effect.succeed({ charged: true }),
});

registerActivity(validateOrder);
registerActivity(billOrder);

const executeOrder = (_payload: { orderId: string }) =>
  Effect.gen(function*() {
    const valid = yield* validateOrder;
    if (!valid) {
      return yield* Effect.fail("Order invalid");
    }
    const billing = yield* billOrder;
    if (!billing.charged) {
      return yield* Effect.fail("Billing failed");
    }
    return { status: `processed:${_payload.orderId}` };
  });

export const activityWorker = defineActivityWorker();

export const orderRunner = defineWorkflowRunner(
  components.effectWorkflows,
  ProcessOrder,
  executeOrder,
  {
    activityWorker: "orderWorkflow:activityWorker",
  },
);

export const startOrder = mutation({
  args: {
    orderId: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const executionId = await Effect.runPromise(
      ProcessOrder.executionId({ orderId: args.orderId }),
    );
    const runnerHandle = await functionHandleForRunner("orderWorkflow:orderRunner");

    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.start(ctx, {
      workflowName: ProcessOrder.name,
      executionId,
      payload: { orderId: args.orderId },
      runner: runnerHandle,
    });
  },
});

export const getOrderExecution = query({
  args: {
    executionId: v.string(),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.getExecution(ctx, args.executionId);
  },
});

export const listOrderExecutions = query({
  args: {
    limit: v.optional(v.number()),
  },
  returns: v.any(),
  handler: async (ctx, args) => {
    const engine = new ConvexWorkflowEngine(components.effectWorkflows);
    return await engine.listExecutions(ctx, {
      workflowName: ProcessOrder.name,
      limit: args.limit,
    });
  },
});
