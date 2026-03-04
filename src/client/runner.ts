import * as Effect from "effect/Effect";
import * as Workflow from "@effect/workflow/Workflow";
import {
  makeUnsafe as makeUnsafeWorkflowEngine,
  WorkflowEngine,
} from "@effect/workflow/WorkflowEngine";
import { createFunctionHandle, internalMutationGeneric } from "convex/server";
import { v } from "convex/values";
import { Workpool, type WorkpoolOptions } from "@convex-dev/workpool";
import type { ComponentApi } from "../component/_generated/component.js";
import { provideConvexCtx } from "./runtime.js";
import { makeConvexEncoded } from "./encoded.js";
import { registerWorkflow } from "./registry.js";
import type { RunnerArgs, RunnerHandle } from "./ConvexWorkflowEngine.js";

export type RunnerMutationArgs = RunnerArgs;

export type RunnerOptions = {
  activityWorker: any;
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
  execute: (payload: object, executionId: string) => Effect.Effect<any, any, any>,
  options: RunnerOptions,
) {
  registerWorkflow(workflow, execute as any);

  return internalMutationGeneric({
    args: {
      executionId: v.string(),
      generation: v.number(),
    },
    handler: async (ctx, args: RunnerMutationArgs) => {
      const hooks = {
        enqueueRunner: async (convexCtx: any, hookArgs: any) => {
          await convexCtx.scheduler.runAfter(0, component.runner.run as any, {
            executionId: hookArgs.executionId,
            generation: hookArgs.generation,
          });
        },
        enqueueActivity: async (convexCtx: any, hookArgs: any) => {
          const workpool = new Workpool(
            component.workpool,
            options.workpoolOptions ?? {},
          );
          const workId = await workpool.enqueueAction(
            convexCtx,
            options.activityWorker,
            {
              workflowName: workflow.name,
              activityName: hookArgs.activity.name,
              executionId: hookArgs.executionId,
              attempt: hookArgs.attempt,
            },
            {
              retry: false,
              onComplete: component.onComplete.handleActivityCompletion as any,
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
        yield* encoded.register(workflow as any, execute as any);
        return yield* encoded.execute(workflow as any, {
          executionId: args.executionId,
          payload: {},
          discard: false,
          parent: undefined,
        });
      });

      const exit = await Effect.runPromiseExit(
        provideConvexCtx(
          Effect.provideService(program as any, WorkflowEngine, engine),
          ctx as any,
        ) as any,
      );

      if (exit._tag === "Failure") {
        await ctx.runMutation(component.executions.completeExecution as any, {
          executionId: args.executionId,
          generation: args.generation,
          kind: "failure",
          error: `Runner failure: ${String((exit as any).cause)}`,
        });
      }
    },
  });
}

export async function functionHandleForRunner(runner: any): Promise<RunnerHandle> {
  return (await createFunctionHandle(runner as any)) as RunnerHandle;
}
