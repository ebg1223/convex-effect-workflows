import { describe, expect, it } from "vitest";
import {
  DEFAULT_EXECUTIONS_PAGE_SIZE,
  MAX_INLINE_PAYLOAD_BYTES,
  MAX_LOG_DATA_BYTES,
  MAX_PAGE_SIZE,
} from "./constants.js";

describe("shared constants", () => {
  it("enforces sane bounds", () => {
    expect(MAX_INLINE_PAYLOAD_BYTES).toBeGreaterThan(MAX_LOG_DATA_BYTES);
    expect(MAX_PAGE_SIZE).toBeGreaterThan(DEFAULT_EXECUTIONS_PAGE_SIZE);
  });
});
