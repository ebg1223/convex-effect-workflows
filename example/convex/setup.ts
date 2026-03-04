/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import schema from "./schema.js";
import { register as registerEffectWorkflows } from "../../src/test.js";
import { register as registerWorkpool } from "@convex-dev/workpool/test";

const modules = import.meta.glob("./**/*.ts");

export function initExampleTest() {
  const t = convexTest(schema, modules);
  registerWorkpool(t, "workpool");
  registerEffectWorkflows(t, "effectWorkflows");
  return t;
}
