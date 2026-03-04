import * as Context from "effect/Context";
import type { GenericActionCtx, GenericDataModel, GenericMutationCtx } from "convex/server";

export type ConvexWorkflowCtx = Pick<
  GenericMutationCtx<GenericDataModel>,
  "runMutation" | "runQuery" | "scheduler"
>;

export type ConvexWorkflowActionCtx = Pick<
  GenericActionCtx<GenericDataModel>,
  "runMutation" | "runQuery" | "runAction"
>;

export class ConvexCtx extends Context.Tag("@convex-dev/effect-workflows/ConvexCtx")<
  ConvexCtx,
  ConvexWorkflowCtx
>() {}

export class ConvexActionCtx extends Context.Tag(
  "@convex-dev/effect-workflows/ConvexActionCtx",
)<ConvexActionCtx, ConvexWorkflowActionCtx>() {}
