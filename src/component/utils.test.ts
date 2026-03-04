import { describe, expect, it } from "vitest";
import {
  generateSpanId,
  generateTraceId,
  toPreview,
  valueSize,
  shouldOffload,
} from "./utils.js";

describe("component utils", () => {
  it("generates stable-length ids", () => {
    expect(generateSpanId()).toHaveLength(16);
    expect(generateTraceId()).toHaveLength(32);
  });

  it("calculates value size", () => {
    expect(valueSize({ a: 1 })).toBeGreaterThan(0);
    expect(valueSize(undefined)).toBeGreaterThanOrEqual(0);
  });

  it("truncates large previews deterministically", () => {
    const value = { data: "x".repeat(10_000) };
    const preview = toPreview(value, 64) as any;
    expect(preview._truncated).toBe(true);
    expect(typeof preview.preview).toBe("string");
  });

  it("identifies offload threshold", () => {
    expect(shouldOffload("x".repeat(10), 1_000)).toBe(false);
    expect(shouldOffload("x".repeat(5_000), 100)).toBe(true);
  });
});
