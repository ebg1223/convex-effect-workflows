import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Workflow from "@effect/workflow/Workflow";
import {
  makeUnsafe as makeUnsafeWorkflowEngine,
  WorkflowEngine,
  type WorkflowInstance,
} from "@effect/workflow/WorkflowEngine";
import { createFunctionHandle, internalMutationGeneric, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { Workpool, type WorkpoolOptions } from "@convex-dev/workpool";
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
import type { ActivityWorkerReference } from "./activityWorker.js";
import { scheduleRunnerFanIn } from "./boundaries.js";

export type RunnerMutationArgs = RunnerArgs;

type MutationReference =
  | FunctionReference<"mutation", "public">
  | FunctionReference<"mutation", "internal">;

type ActionReference =
  | FunctionReference<"action", "public">
  | FunctionReference<"action", "internal">;

function asMutationReference(reference: unknown): MutationReference {
  return reference as MutationReference;
}

function asActionReference(reference: ActivityWorkerReference): ActionReference {
  return reference as unknown as ActionReference;
}

export type RunnerOptions = {
  activityWorker: ActivityWorkerReference;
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
          const workpool = new Workpool(
            component.workpool,
            options.workpoolOptions ?? {},
          );
          const workId = await workpool.enqueueAction(
            convexCtx,
            asActionReference(options.activityWorker),
            {
              workflowName: workflow.name,
              activityName: hookArgs.activity.name,
              executionId: hookArgs.executionId,
              attempt: hookArgs.attempt,
            },
            {
              retry: false,
              onComplete: asMutationReference(
                component.onComplete.handleActivityCompletion,
              ),
              context: {
                executionId: hookArgs.executionId,
                stepNumber: hookArgs.stepNumber,
                spanId: hookArgs.spanId,
                generation: hookArgs.generation,
              },
            },
          );
          return workId;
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
  runner: MutationReference,
): Promise<RunnerHandle> {
  return (await createFunctionHandle(runner)) as RunnerHandle;
}
