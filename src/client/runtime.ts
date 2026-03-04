import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import {
  makeUnsafe as makeUnsafeWorkflowEngine,
  WorkflowEngine,
} from "@effect/workflow/WorkflowEngine";
import type { ComponentApi } from "../component/_generated/component.js";
import { ConvexCtx, type ConvexWorkflowCtx } from "./ConvexCtx.js";
import { makeConvexEncoded, type ConvexEncodedHooks } from "./encoded.js";

export function makeWorkflowEngine(
  component: ComponentApi,
  hooks: ConvexEncodedHooks,
): WorkflowEngine["Type"] {
  return makeUnsafeWorkflowEngine(makeConvexEncoded(component, hooks));
}

export function provideConvexCtx<A, E, R>(
  effect: Effect.Effect<A, E, R>,
  ctx: ConvexWorkflowCtx,
): Effect.Effect<A, E, Exclude<R, ConvexCtx>> {
  return Effect.provideService(effect, ConvexCtx, ctx) as any;
}

export function layerConvexWorkflowEngine(
  component: ComponentApi,
  hooks: ConvexEncodedHooks,
): Layer.Layer<WorkflowEngine> {
  return Layer.succeed(WorkflowEngine, makeWorkflowEngine(component, hooks));
}
