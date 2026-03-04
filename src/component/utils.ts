import { getConvexSize, type Value } from "convex/values";
import {
  MAX_INLINE_PAYLOAD_BYTES,
  MAX_PREVIEW_STRING_BYTES,
} from "../shared/constants.js";

export function nowTs() {
  return Date.now();
}

export function randomHex(size = 16): string {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateTraceId(): string {
  return randomHex(16);
}

export function generateSpanId(): string {
  return randomHex(8);
}

type TruncatedPreview = {
  _truncated: true;
  preview: string;
  originalSize?: number;
};

export function valueSize(value: unknown): number {
  try {
    // Boundary note: getConvexSize validates Convex Value shape at runtime and
    // throws for unsupported values, which we convert to size=0.
    return getConvexSize((value ?? null) as Value);
  } catch {
    return 0;
  }
}

export function toPreview(
  value: unknown,
  maxBytes = MAX_PREVIEW_STRING_BYTES,
): Value | TruncatedPreview | undefined {
  if (value === undefined) {
    return undefined;
  }

  let json: string | undefined;
  try {
    json = JSON.stringify(value);
  } catch {
    return { _truncated: true, preview: "<non-serializable>" };
  }

  if (json === undefined) {
    return { _truncated: true, preview: "<non-serializable>" };
  }

  if (json.length <= maxBytes) {
    return value as Value;
  }

  return {
    _truncated: true,
    preview: json.slice(0, maxBytes),
    originalSize: json.length,
  };
}

export function shouldOffload(value: unknown, inlineLimit = MAX_INLINE_PAYLOAD_BYTES) {
  return valueSize(value) > inlineLimit;
}
