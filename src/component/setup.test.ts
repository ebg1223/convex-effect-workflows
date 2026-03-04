/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import workpool from "@convex-dev/workpool/test";
import schema from "./schema.js";

const modules = import.meta.glob("./**/*.ts");

export function initConvexTest() {
  const t = convexTest(schema, modules);
  workpool.register(t);
  return t;
}

import { test } from "vitest";
test("setup", () => {});
