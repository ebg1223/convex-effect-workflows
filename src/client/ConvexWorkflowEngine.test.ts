import { describe, expect, test } from "vitest";
import { ConvexWorkflowEngine } from "./ConvexWorkflowEngine.js";

describe("ConvexWorkflowEngine runner dispatch", () => {
  test("start schedules component runner fan-in when execution is newly created", async () => {
    const createExecutionRef = Symbol("createExecution");
    const runnerRunRef = Symbol("runner.run");

    const scheduled: Array<{ delay: number; fn: unknown; args: unknown }> = [];

    const engine = new ConvexWorkflowEngine({
      executions: { createExecution: createExecutionRef },
      runner: { run: runnerRunRef },
    } as any);

    const ctx = {
      runMutation: async (fn: unknown) => {
        if (fn === createExecutionRef) {
          return { created: true };
        }
        throw new Error("unexpected mutation");
      },
      runQuery: async () => null,
      scheduler: {
        runAfter: async (delay: number, fn: unknown, args: unknown) => {
          scheduled.push({ delay, fn, args });
          return "scheduled" as any;
        },
      },
    } as any;

    const executionId = await engine.start(ctx, {
      workflowName: "orderWorkflow",
      executionId: "exec-1",
      payload: { id: 1 },
      runner: "function://runner" as any,
    });

    expect(executionId).toBe("exec-1");
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toEqual({
      delay: 0,
      fn: runnerRunRef,
      args: { executionId: "exec-1", generation: 0 },
    });
  });

  test("start does not schedule runner when execution already exists", async () => {
    const createExecutionRef = Symbol("createExecution");
    const runnerRunRef = Symbol("runner.run");

    const scheduled: Array<unknown> = [];

    const engine = new ConvexWorkflowEngine({
      executions: { createExecution: createExecutionRef },
      runner: { run: runnerRunRef },
    } as any);

    const ctx = {
      runMutation: async () => ({ created: false }),
      runQuery: async () => null,
      scheduler: {
        runAfter: async (_delay: number, _fn: unknown, _args: unknown) => {
          scheduled.push(true);
          return "scheduled" as any;
        },
      },
    } as any;

    await engine.start(ctx, {
      workflowName: "orderWorkflow",
      executionId: "exec-2",
      payload: { id: 2 },
      runner: "function://runner" as any,
    });

    expect(scheduled).toHaveLength(0);
  });

  test("resume schedules runner fan-in for active execution and skips terminal", async () => {
    const getExecutionRef = Symbol("getExecution");
    const runnerRunRef = Symbol("runner.run");

    const scheduled: Array<{ fn: unknown; args: unknown }> = [];

    const engine = new ConvexWorkflowEngine({
      executions: { getExecution: getExecutionRef },
      runner: { run: runnerRunRef },
    } as any);

    const ctx = {
      runMutation: async () => null,
      runQuery: async (_fn: unknown, args: any) => {
        if (args.executionId === "exec-active") {
          return { status: "running", generation: 7 };
        }
        if (args.executionId === "exec-terminal") {
          return { status: "completed", generation: 9 };
        }
        return null;
      },
      scheduler: {
        runAfter: async (_delay: number, fn: unknown, args: unknown) => {
          scheduled.push({ fn, args });
          return "scheduled" as any;
        },
      },
    } as any;

    await engine.resume(ctx, {
      executionId: "exec-active",
    });

    await engine.resume(ctx, {
      executionId: "exec-terminal",
    });

    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toEqual({
      fn: runnerRunRef,
      args: { executionId: "exec-active", generation: 7 },
    });
  });
});
