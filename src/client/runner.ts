import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Workflow from "@effect/workflow/Workflow";
import {
  makeUnsafe as makeUnsafeWorkflowEngine,
  WorkflowEngine,
  type WorkflowInstance,
} from "@effect/workflow/WorkflowEngine";
import {
  createFunctionHandle,
  internalMutationGeneric,
  makeFunctionReference,
  type FunctionReference,
} from "convex/server";
import { v } from "convex/values";
import type { WorkpoolOptions } from "@convex-dev/workpool";
import type { ComponentApi } from "../component/_generated/component.js";
import { provideConvexCtx } from "./runtime.js";
import type { ConvexWorkflowCtx } from "./ConvexCtx.js";
import {
  makeConvexEncoded,
  type ActivityEnqueueArgs,
  type RunnerEnqueueArgs,
} from "./encoded.js";
import { registerWorkflow } from "./registry.js";
import type { RunnerArgs, RunnerHandle } from "./ConvexWorkflowEngine.js";
import {
  enqueueActivity,
  scheduleRunnerFanIn,
} from "./boundaries.js";

export type RunnerMutationArgs = RunnerArgs;

type MutationReference =
  | FunctionReference<"mutation", "public">
  | FunctionReference<"mutation", "internal">;

type ActionReference =
  | FunctionReference<"action", "public">
  | FunctionReference<"action", "internal">;

export type RunnerReference = MutationReference | string;

function asMutationReference(reference: unknown): MutationReference {
  return reference as MutationReference;
}

function asRunnerMutationReference(reference: RunnerReference): MutationReference {
  if (typeof reference === "string") {
    return makeFunctionReference<"mutation", RunnerMutationArgs, void>(reference);
  }
  return reference;
}

export type ActivityWorkerTarget = ActionReference | string;

async function activityWorkerHandle(
  reference: ActivityWorkerTarget,
): Promise<string> {
  if (typeof reference === "string") {
    const fnRef = makeFunctionReference<"action">(reference);
    return await createFunctionHandle(fnRef);
  }
  return await createFunctionHandle(reference);
}

export type RunnerOptions = {
  // Prefer a module path string like "orderWorkflow:activityWorker".
  // Registered function objects from internalActionGeneric are not valid
  // FunctionReferences for createFunctionHandle at runtime.
  activityWorker: ActivityWorkerTarget;
  workpoolOptions?: WorkpoolOptions;
};

/**
 * Define a workflow runner mutation for one workflow.
 *
 * The runner executes one deterministic tick by calling the encoded engine
 * directly (not `WorkflowEngine.execute`), avoiding in-mutation suspended loops.
 * Suspension/resume is handled via component.onComplete.
 */
export function defineWorkflowRunner(
  component: ComponentApi,
  workflow: Workflow.Any,
  execute: (
    payload: object,
    executionId: string,
  ) => Effect.Effect<unknown, unknown, WorkflowInstance | WorkflowEngine>,
  options: RunnerOptions,
) {
  registerWorkflow(workflow, execute);

  return internalMutationGeneric({
    args: {
      executionId: v.string(),
      generation: v.number(),
    },
    handler: async (ctx, args: RunnerMutationArgs) => {
      const workerHandle = await activityWorkerHandle(options.activityWorker);

      const hooks = {
        enqueueRunner: async (
          convexCtx: ConvexWorkflowCtx,
          hookArgs: RunnerEnqueueArgs,
        ) => {
          await scheduleRunnerFanIn(convexCtx.scheduler, component, {
            executionId: hookArgs.executionId,
            generation: hookArgs.generation,
          });
        },
        enqueueActivity: async (
          convexCtx: ConvexWorkflowCtx,
          hookArgs: ActivityEnqueueArgs,
        ) => {
          return await enqueueActivity(convexCtx.runMutation, component, {
            executionId: hookArgs.executionId,
            generation: hookArgs.generation,
            workflowName: workflow.name,
            activityName: hookArgs.activity.name,
            attempt: hookArgs.attempt,
            stepNumber: hookArgs.stepNumber,
            spanId: hookArgs.spanId,
            activityWorkerHandle: workerHandle,
            workpoolOptions: options.workpoolOptions,
          });
        },
      };

      const encoded = makeConvexEncoded(component, hooks);
      const engine = makeUnsafeWorkflowEngine(encoded);

      const program = Effect.gen(function*() {
        yield* encoded.register(workflow, execute);
        return yield* encoded.execute(workflow, {
          executionId: args.executionId,
          payload: {},
          discard: false,
          parent: undefined,
        });
      });

      const exit = await Effect.runPromiseExit(
        provideConvexCtx(
          Effect.provideService(program, WorkflowEngine, engine),
          ctx,
        ) as Effect.Effect<unknown, never, never>,
      );

      if (Exit.isFailure(exit)) {
        await ctx.runMutation(asMutationReference(component.executions.completeExecution), {
          executionId: args.executionId,
          generation: args.generation,
          kind: "failure",
          error: `Runner failure: ${String(exit.cause)}`,
        });
      }
    },
  });
}

export async function functionHandleForRunner(
  runner: RunnerReference,
): Promise<RunnerHandle> {
  return (await createFunctionHandle(asRunnerMutationReference(runner))) as RunnerHandle;
}
