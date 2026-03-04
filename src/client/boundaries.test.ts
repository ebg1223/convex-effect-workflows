import { describe, expect, test, vi } from "vitest";
import {
  enqueueActivity,
  scheduleDeferredCompletion,
  scheduleRunnerFanIn,
} from "./boundaries.js";

describe("client boundaries", () => {
  test("enqueueActivity delegates to component.runner.enqueueActivity", async () => {
    const runMutation = vi.fn(async () => "work-123");
    const runnerEnqueueRef = { _ref: "runner:enqueueActivity" };

    const result = await enqueueActivity(
      runMutation as any,
      {
        runner: {
          enqueueActivity: runnerEnqueueRef,
        },
      } as any,
      {
        executionId: "exec-1",
        generation: 0,
        workflowName: "wf",
        activityName: "validateOrder",
        attempt: 1,
        stepNumber: 0,
        spanId: "span-1",
        activityWorkerHandle: "function://worker",
      },
    );

    expect(result).toBe("work-123");
    expect(runMutation).toHaveBeenCalledTimes(1);
    expect(runMutation).toHaveBeenCalledWith(runnerEnqueueRef, {
      executionId: "exec-1",
      generation: 0,
      workflowName: "wf",
      activityName: "validateOrder",
      attempt: 1,
      stepNumber: 0,
      spanId: "span-1",
      activityWorkerHandle: "function://worker",
    });
  });

  test("scheduleRunnerFanIn uses component runner mutation reference", async () => {
    const runAfter = vi.fn(async () => "scheduled");
    const runnerRef = { _ref: "runner:run" };

    await scheduleRunnerFanIn(
      { runAfter } as any,
      { runner: { run: runnerRef } } as any,
      { executionId: "exec-2", generation: 3 },
    );

    expect(runAfter).toHaveBeenCalledWith(0, runnerRef, {
      executionId: "exec-2",
      generation: 3,
    });
  });

  test("scheduleDeferredCompletion uses component deferred mutation reference", async () => {
    const runAfter = vi.fn(async () => "scheduled");
    const deferredRef = { _ref: "deferreds:deferredDone" };

    await scheduleDeferredCompletion(
      { runAfter } as any,
      { deferreds: { deferredDone: deferredRef } } as any,
      500,
      {
        executionId: "exec-3",
        deferredName: "clock/wake",
        exit: { ok: true },
      },
    );

    expect(runAfter).toHaveBeenCalledWith(500, deferredRef, {
      executionId: "exec-3",
      deferredName: "clock/wake",
      exit: { ok: true },
    });
  });
});
