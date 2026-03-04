/// <reference types="vite/client" />
import type { TestConvex } from "convex-test";
import type { GenericSchema, SchemaDefinition } from "convex/server";
import workpool from "@convex-dev/workpool/test";
import schema from "./component/schema.js";

const modules = import.meta.glob("./component/**/*.ts");

export function register(
  t: TestConvex<SchemaDefinition<GenericSchema, boolean>>,
  name: string = "effectWorkflows",
) {
  t.registerComponent(name, schema, modules);
  workpool.register(t);
}

export default { register, schema, modules };
