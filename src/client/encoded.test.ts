import { describe, expect, test } from "vitest";
import * as Effect from "effect/Effect";
import * as Workflow from "@effect/workflow/Workflow";
import * as Schema from "effect/Schema";
import * as DurableClock from "@effect/workflow/DurableClock";
import { makeConvexEncoded } from "./encoded.js";
import { ConvexCtx } from "./ConvexCtx.js";

describe("makeConvexEncoded scheduleClock", () => {
  test("schedules deferred completion wake", async () => {
    const deferredDoneRef = Symbol("deferredDone");
    const getExecutionRef = Symbol("getExecution");

    const scheduled: Array<{ delay: number; fn: unknown; args: unknown }> = [];

    const ctx = {
      runQuery: async (fn: unknown, args: any) => {
        if (fn === getExecutionRef) {
          return {
            executionId: args.executionId,
            generation: 3,
            status: "running",
            runnerHandle: "function://runner",
          };
        }
        throw new Error("unexpected query");
      },
      runMutation: async () => {
        throw new Error("unexpected mutation");
      },
      scheduler: {
        runAfter: async (delay: number, fn: unknown, args: unknown) => {
          scheduled.push({ delay, fn, args });
          return "scheduled-id" as any;
        },
      },
    };

    const component = {
      executions: {
        getExecution: getExecutionRef,
      },
      deferreds: {
        deferredDone: deferredDoneRef,
      },
    } as any;

    const encoded = makeConvexEncoded(component, {
      enqueueRunner: async () => {},
      enqueueActivity: async () => "work-id",
    });

    const workflow = Workflow.make({
      name: "clockWorkflow",
      payload: Schema.Struct({ id: Schema.String }),
      success: Schema.String,
      error: Schema.String,
      idempotencyKey: (p) => p.id,
    });

    const clock = DurableClock.make({
      name: "wait",
      duration: 1000,
    });

    await Effect.runPromise(
      Effect.provideService(
        encoded.scheduleClock(workflow as any, {
          executionId: "exec-1",
          clock,
        }) as any,
        ConvexCtx,
        ctx as any,
      ),
    );

    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.delay).toBe(1000);
    expect(scheduled[0]?.fn).toBe(deferredDoneRef);
  });

  test("schedules only deferred completion when no runnerHandle", async () => {
    const deferredDoneRef = Symbol("deferredDone");
    const getExecutionRef = Symbol("getExecution");

    const scheduled: Array<{ delay: number; fn: unknown; args: unknown }> = [];

    const ctx = {
      runQuery: async (fn: unknown, args: any) => {
        if (fn === getExecutionRef) {
          return {
            executionId: args.executionId,
            generation: 1,
            status: "running",
            runnerHandle: undefined,
          };
        }
        throw new Error("unexpected query");
      },
      runMutation: async () => {
        throw new Error("unexpected mutation");
      },
      scheduler: {
        runAfter: async (delay: number, fn: unknown, args: unknown) => {
          scheduled.push({ delay, fn, args });
          return "scheduled-id" as any;
        },
      },
    };

    const component = {
      executions: {
        getExecution: getExecutionRef,
      },
      deferreds: {
        deferredDone: deferredDoneRef,
      },
    } as any;

    const encoded = makeConvexEncoded(component, {
      enqueueRunner: async () => {},
      enqueueActivity: async () => "work-id",
    });

    const workflow = Workflow.make({
      name: "clockWorkflow",
      payload: Schema.Struct({ id: Schema.String }),
      success: Schema.String,
      error: Schema.String,
      idempotencyKey: (p) => p.id,
    });

    const clock = DurableClock.make({
      name: "wait",
      duration: 250,
    });

    await Effect.runPromise(
      Effect.provideService(
        encoded.scheduleClock(workflow as any, {
          executionId: "exec-2",
          clock,
        }) as any,
        ConvexCtx,
        ctx as any,
      ),
    );

    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.delay).toBe(250);
    expect(scheduled[0]?.fn).toBe(deferredDoneRef);
  });
});
