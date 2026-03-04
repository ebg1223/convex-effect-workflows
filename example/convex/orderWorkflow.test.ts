/// <reference types="vite/client" />

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { initExampleTest } from "./setup.js";
import { api } from "./_generated/api.js";

// Note: These host-app tests require full Convex component path resolution for nested
// workpool function references. Keep these as manual integration tests for
// `convex dev` host app validation.
describe.skip("example host app workflow e2e", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("startOrder runs through workpool and completes", async () => {
    const t = initExampleTest();

    const executionId = await t.mutation(api.orderWorkflow.startOrder as any, {
      orderId: "ord_1",
    });

    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });

    const detail = await t.query(api.orderWorkflow.getOrderExecution as any, { executionId });

    expect(detail).toBeTruthy();
    expect(detail.execution.status).toBe("completed");
    expect(detail.execution.resultKind).toBe("success");
    expect(detail.execution.resultPreview).toEqual({ status: "processed:ord_1" });

    expect(detail.steps.length).toBeGreaterThanOrEqual(2);
    expect(detail.steps.every((step: any) => step.state === "completed")).toBe(true);
    expect(detail.spans.length).toBeGreaterThanOrEqual(2);
  });

  test("idempotency key produces same execution id and no duplicate runs", async () => {
    const t = initExampleTest();

    const first = await t.mutation(api.orderWorkflow.startOrder as any, {
      orderId: "ord_same",
    });
    const second = await t.mutation(api.orderWorkflow.startOrder as any, {
      orderId: "ord_same",
    });

    expect(first).toBe(second);

    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });

    const list = await t.query(api.orderWorkflow.listOrderExecutions as any, { limit: 20 });
    const matching = list.page.filter((row: any) => row.executionId === first);
    expect(matching).toHaveLength(1);
  });

  test("listOrderExecutions returns filtered workflow executions", async () => {
    const t = initExampleTest();

    await t.mutation(api.orderWorkflow.startOrder as any, { orderId: "ord_a" });
    await t.mutation(api.orderWorkflow.startOrder as any, { orderId: "ord_b" });
    await t.mutation(api.orderWorkflow.startOrder as any, { orderId: "ord_c" });

    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });

    const list = await t.query(api.orderWorkflow.listOrderExecutions as any, { limit: 10 });
    expect(list.page.length).toBeGreaterThanOrEqual(3);
    expect(list.page.every((row: any) => row.workflowName === "processOrder")).toBe(true);
  });
});
