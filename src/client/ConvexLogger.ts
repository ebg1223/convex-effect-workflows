import * as HashMap from "effect/HashMap";
import * as List from "effect/List";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import type { FiberId } from "effect/FiberId";
import type { GenericMutationCtx, GenericDataModel } from "convex/server";
import type { ComponentApi } from "../component/_generated/component.js";

type MutationRunCtx = Pick<
  GenericMutationCtx<GenericDataModel>,
  "runMutation"
>;

function messageToString(message: unknown): string {
  if (typeof message === "string") return message;
  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
}

export function makeConvexLogger(
  component: ComponentApi,
  ctx: MutationRunCtx,
  executionId: string,
  traceId?: string,
): Logger.Logger<unknown, void> {
  return Logger.make((options) => {
    const span = List.head(options.spans);
    const spanId = Option.match(span, {
      onNone: () => undefined,
      onSome: (currentSpan) => currentSpan.label,
    });

    void ctx
      .runMutation(component.logs.appendLog, {
        executionId,
        traceId,
        spanId,
        level: (options.logLevel.label.toLowerCase() as "debug" | "info" | "warn" | "error"),
        source: "workflow",
        message: messageToString(options.message),
        data: {
          annotations: HashMap.toEntries(options.annotations),
        },
      })
      .catch(() => {
        // Never fail the workflow because logging persistence fails.
      });
  });
}
