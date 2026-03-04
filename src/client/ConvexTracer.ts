import * as Context from "effect/Context";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Tracer from "effect/Tracer";
import type { GenericDataModel, GenericMutationCtx } from "convex/server";
import type { ComponentApi } from "../component/_generated/component.js";

type MutationRunCtx = Pick<GenericMutationCtx<GenericDataModel>, "runMutation">;

export function makeConvexTracer(
  component: ComponentApi,
  ctx: MutationRunCtx,
  executionId: string,
  traceId: string,
): Tracer.Tracer {
  return Tracer.make({
    span: (name, parent, _context, _links, _startTime, kind, options) => {
      const parentSpanId = Option.match(parent, {
        onNone: () => undefined,
        onSome: (span) => span.spanId,
      });
      const spanId = crypto.randomUUID().replaceAll("-", "").slice(0, 16);

      void ctx
        .runMutation(component.spans.createSpan, {
          executionId,
          traceId,
          spanId,
          parentSpanId,
          name,
          kind: (kind === "server" || kind === "client" || kind === "producer" || kind === "consumer"
            ? "system"
            : "system") as any,
          input: undefined,
          attributes: options?.attributes,
        })
        .catch(() => {});

      const attributes = new Map<string, unknown>(
        options?.attributes ? Object.entries(options.attributes) : [],
      );

      const span: Tracer.Span = {
        _tag: "Span",
        name,
        spanId,
        traceId,
        parent,
        context: Context.empty(),
        status: { _tag: "Started", startTime: 0n },
        attributes,
        links: [],
        sampled: true,
        kind,
        end: (_endTime, exit) => {
          void ctx
            .runMutation(component.spans.endSpan, {
              executionId,
              spanId,
              output: Exit.isSuccess(exit) ? exit.value : undefined,
              error: Exit.isFailure(exit) ? String(exit.cause) : undefined,
              attributes: Object.fromEntries(attributes.entries()),
            })
            .catch(() => {});
        },
        attribute: (key, value) => {
          attributes.set(key, value);
        },
        event: () => {},
        addLinks: () => {},
      };

      return span;
    },
    context: (f) => f(),
  });
}
