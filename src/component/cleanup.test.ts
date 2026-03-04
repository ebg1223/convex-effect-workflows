/// <reference types="vite/client" />

import { describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api.js";
import { initConvexTest } from "./setup.test.js";

const OLD_DATE = new Date("2025-01-01T00:00:00.000Z");
const NOW_DATE = new Date("2026-03-01T00:00:00.000Z");

function largeValue() {
  return "x".repeat(300_000);
}

describe("cleanup API", () => {
  test("deletes old terminal execution artifacts and keeps active recent execution", async () => {
    vi.useFakeTimers();
    try {
      const t = initConvexTest();

      vi.setSystemTime(OLD_DATE);

      const big = largeValue();

      await t.mutation(api.executions.createExecution, {
        workflowName: "cleanupWorkflow",
        executionId: "exec-old-terminal",
        payload: { big },
      });

      await t.mutation(api.journalSteps.appendJournalStep, {
        executionId: "exec-old-terminal",
        stepNumber: 0,
        kind: "activity",
        name: "process",
        signature: {
          kind: "activity",
          opName: "process",
          attempt: 1,
        },
        attempt: 1,
        input: { big },
      });

      await t.mutation(api.journalSteps.suspendJournalStep, {
        executionId: "exec-old-terminal",
        stepNumber: 0,
        workId: "work-old-1",
      });

      await t.mutation(api.journalSteps.completeJournalStep, {
        executionId: "exec-old-terminal",
        stepNumber: 0,
        runResult: {
          kind: "success",
          valuePreview: { big },
        },
      });

      await t.mutation(api.activityCompletions.recordCompletion, {
        workId: "work-old-1",
        executionId: "exec-old-terminal",
        stepNumber: 0,
      });

      const execution = await t.query(api.executions.getExecution, {
        executionId: "exec-old-terminal",
      });
      expect(execution).toBeTruthy();

      await t.mutation(api.spans.createSpan, {
        executionId: "exec-old-terminal",
        traceId: execution!.traceId,
        spanId: "span-old-1",
        name: "process",
        kind: "activity",
        stepNumber: 0,
        input: { big },
      });

      await t.mutation(api.spans.endSpan, {
        executionId: "exec-old-terminal",
        spanId: "span-old-1",
        output: { big },
      });

      await t.mutation(api.logs.appendLog, {
        executionId: "exec-old-terminal",
        traceId: execution!.traceId,
        spanId: "span-old-1",
        stepNumber: 0,
        level: "info",
        source: "activity",
        message: "completed",
      });

      await t.mutation(api.deferreds.deferredDone, {
        executionId: "exec-old-terminal",
        deferredName: "approval",
        exit: { big },
      });

      await t.mutation(api.executions.completeExecution, {
        executionId: "exec-old-terminal",
        generation: 0,
        kind: "success",
        result: { big },
      });

      vi.setSystemTime(NOW_DATE);

      await t.mutation(api.executions.createExecution, {
        workflowName: "cleanupWorkflow",
        executionId: "exec-recent-active",
        payload: { ok: true },
      });

      const payloadsBefore = await t.run(async (ctx) => {
        const payloads = await ctx.db.query("payloads").collect();
        return payloads.length;
      });
      expect(payloadsBefore).toBeGreaterThan(0);

      const result = await t.mutation(api.cleanup.cleanupOldExecutions, {
        retentionDays: 30,
        limit: 50,
      });

      expect(result.deletedCount).toBe(1);
      expect(result.hasMore).toBe(false);

      const deletedExecution = await t.query(api.executions.getExecution, {
        executionId: "exec-old-terminal",
      });
      expect(deletedExecution).toBeNull();

      const keptExecution = await t.query(api.executions.getExecution, {
        executionId: "exec-recent-active",
      });
      expect(keptExecution).toBeTruthy();
      expect(keptExecution!.status).toBe("pending");

      const stepsAfter = await t.query(api.journalSteps.listJournalSteps, {
        executionId: "exec-old-terminal",
        limit: 10,
      });
      expect(stepsAfter.page).toHaveLength(0);

      const spansAfter = await t.query(api.spans.listExecutionSpans, {
        executionId: "exec-old-terminal",
        limit: 10,
      });
      expect(spansAfter.page).toHaveLength(0);

      const logsAfter = await t.query(api.logs.listExecutionLogs, {
        executionId: "exec-old-terminal",
        limit: 10,
      });
      expect(logsAfter.page).toHaveLength(0);

      const completionExists = await t.query(api.activityCompletions.completionExists, {
        workId: "work-old-1",
      });
      expect(completionExists).toBe(false);

      const payloadsAfter = await t.run(async (ctx) => {
        const payloads = await ctx.db.query("payloads").collect();
        return payloads.length;
      });
      expect(payloadsAfter).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("respects batch limit and signals/schedules follow-up", async () => {
    vi.useFakeTimers();
    try {
      const t = initConvexTest();

      vi.setSystemTime(OLD_DATE);

      for (let i = 0; i < 5; i++) {
        await t.mutation(api.executions.createExecution, {
          workflowName: "cleanupBatchWorkflow",
          executionId: `exec-old-${i}`,
          payload: { i },
        });
        await t.mutation(api.executions.completeExecution, {
          executionId: `exec-old-${i}`,
          generation: 0,
          kind: "success",
          result: { i },
        });
      }

      vi.setSystemTime(NOW_DATE);

      const firstPass = await t.mutation(api.cleanup.cleanupOldExecutions, {
        retentionDays: 30,
        limit: 2,
      });

      expect(firstPass.deletedCount).toBe(2);
      expect(firstPass.hasMore).toBe(true);

      await t.finishAllScheduledFunctions(() => {
        vi.runAllTimers();
      });

      const remaining = await t.query(api.dashboard.listExecutions, {
        workflowName: "cleanupBatchWorkflow",
        limit: 20,
      });
      expect(remaining.page).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
