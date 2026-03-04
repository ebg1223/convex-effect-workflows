/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { api } from "./_generated/api.js";
import { initConvexTest } from "./setup.test.js";
import {
  MAX_INLINE_PAYLOAD_BYTES,
  MAX_LOG_DATA_BYTES,
  MAX_SPAN_ATTR_BYTES,
  DEFAULT_RETENTION_DAYS,
} from "../shared/constants.js";

describe("config API", () => {
  test("getConfig returns defaults when unset", async () => {
    const t = initConvexTest();

    const config = await t.query(api.config.getConfig, {});

    expect(config).toEqual({
      maxInlineBytes: MAX_INLINE_PAYLOAD_BYTES,
      maxLogDataBytes: MAX_LOG_DATA_BYTES,
      maxSpanAttrBytes: MAX_SPAN_ATTR_BYTES,
      retentionDays: DEFAULT_RETENTION_DAYS,
      defaultLogLevel: "info",
    });
  });

  test("setConfig performs partial updates and merges with defaults", async () => {
    const t = initConvexTest();

    // Set partial config
    const result1 = await t.mutation(api.config.setConfig, {
      retentionDays: 60,
      defaultLogLevel: "debug",
    });

    expect(result1).toEqual({
      maxInlineBytes: MAX_INLINE_PAYLOAD_BYTES,
      maxLogDataBytes: MAX_LOG_DATA_BYTES,
      maxSpanAttrBytes: MAX_SPAN_ATTR_BYTES,
      retentionDays: 60,
      defaultLogLevel: "debug",
    });

    // Verify with getConfig
    const fetched = await t.query(api.config.getConfig, {});
    expect(fetched).toEqual(result1);

    // Update more fields (should merge, not replace)
    const result2 = await t.mutation(api.config.setConfig, {
      maxInlineBytes: 128_000,
    });

    expect(result2).toEqual({
      maxInlineBytes: 128_000,
      maxLogDataBytes: MAX_LOG_DATA_BYTES,
      maxSpanAttrBytes: MAX_SPAN_ATTR_BYTES,
      retentionDays: 60,
      defaultLogLevel: "debug",
    });
  });

  test("setConfig rejects invalid numeric values", async () => {
    const t = initConvexTest();

    // Zero should be rejected
    await expect(
      t.mutation(api.config.setConfig, { maxInlineBytes: 0 }),
    ).rejects.toThrow("maxInlineBytes must be a positive integer");

    // Negative should be rejected
    await expect(
      t.mutation(api.config.setConfig, { retentionDays: -5 }),
    ).rejects.toThrow("retentionDays must be a positive integer");

    // Non-integer should be rejected
    await expect(
      t.mutation(api.config.setConfig, { maxLogDataBytes: 12.5 }),
    ).rejects.toThrow("maxLogDataBytes must be a positive integer");

    // NaN should be rejected
    await expect(
      t.mutation(api.config.setConfig, { maxSpanAttrBytes: NaN }),
    ).rejects.toThrow("maxSpanAttrBytes must be a positive integer");
  });

  test("setConfig validates all numeric fields independently", async () => {
    const t = initConvexTest();

    // Multiple invalid fields - should fail on first validation error
    await expect(
      t.mutation(api.config.setConfig, {
        maxInlineBytes: -1,
        retentionDays: 0,
      }),
    ).rejects.toThrow("maxInlineBytes must be a positive integer");

    // After fixing first error, second should be caught
    await expect(
      t.mutation(api.config.setConfig, {
        maxInlineBytes: 1000,
        retentionDays: 0,
      }),
    ).rejects.toThrow("retentionDays must be a positive integer");
  });

  test("setConfig with valid positive integers succeeds", async () => {
    const t = initConvexTest();

    const result = await t.mutation(api.config.setConfig, {
      maxInlineBytes: 1,
      maxLogDataBytes: 1,
      maxSpanAttrBytes: 1,
      retentionDays: 1,
    });

    expect(result).toEqual({
      maxInlineBytes: 1,
      maxLogDataBytes: 1,
      maxSpanAttrBytes: 1,
      retentionDays: 1,
      defaultLogLevel: "info",
    });
  });

  test("defaultLogLevel accepts all valid values", async () => {
    const t = initConvexTest();

    const validLevels: Array<"debug" | "info" | "warn" | "error"> = [
      "debug",
      "info",
      "warn",
      "error",
    ];

    for (const level of validLevels) {
      const result = await t.mutation(api.config.setConfig, {
        defaultLogLevel: level,
      });
      expect(result.defaultLogLevel).toBe(level);
    }
  });

  test("setConfig returns resolved config after update", async () => {
    const t = initConvexTest();

    const initial = await t.mutation(api.config.setConfig, {
      maxInlineBytes: 500_000,
      retentionDays: 90,
    });

    // Verify the returned config includes all fields with correct values
    expect(initial.maxInlineBytes).toBe(500_000);
    expect(initial.retentionDays).toBe(90);
    expect(initial.defaultLogLevel).toBe("info"); // default
    expect(initial.maxLogDataBytes).toBe(MAX_LOG_DATA_BYTES); // preserved default
    expect(initial.maxSpanAttrBytes).toBe(MAX_SPAN_ATTR_BYTES); // preserved default
  });
});