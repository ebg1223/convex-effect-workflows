import type {
  FunctionHandle,
  GenericDataModel,
  GenericMutationCtx,
  GenericQueryCtx,
} from "convex/server";
import type { ComponentApi } from "../component/_generated/component.js";

export type MutationRunCtx = Pick<
  GenericMutationCtx<GenericDataModel>,
  "runMutation" | "runQuery" | "scheduler"
>;

export type QueryRunCtx = Pick<GenericQueryCtx<GenericDataModel>, "runQuery">;

export type RunnerArgs = {
  executionId: string;
  generation: number;
};

export type RunnerHandle = FunctionHandle<"mutation", RunnerArgs, void>;

export type StartWorkflowArgs = {
  workflowName: string;
  executionId: string;
  payload: unknown;
  runner: RunnerHandle;
  tenantId?: string;
  parentExecutionId?: string;
  traceId?: string;
};

export type ResumeWorkflowArgs = {
  executionId: string;
};

export class ConvexWorkflowEngine {
  constructor(public component: ComponentApi) {}

  async start(ctx: MutationRunCtx, args: StartWorkflowArgs) {
    const { created } = await ctx.runMutation(this.component.executions.createExecution, {
      workflowName: args.workflowName,
      executionId: args.executionId,
      payload: args.payload,
      tenantId: args.tenantId,
      parentExecutionId: args.parentExecutionId,
      traceId: args.traceId,
      runnerHandle: args.runner as string,
    });

    if (created) {
      await ctx.scheduler.runAfter(0, this.component.runner.run as any, {
        executionId: args.executionId,
        generation: 0,
      });
    }

    return args.executionId;
  }

  async poll(ctx: QueryRunCtx, executionId: string) {
    return await ctx.runQuery(this.component.executions.getExecution, {
      executionId,
    });
  }

  async interrupt(ctx: MutationRunCtx, executionId: string, reason?: string) {
    return await ctx.runMutation(this.component.executions.interruptExecution, {
      executionId,
      reason,
    });
  }

  async resume(ctx: MutationRunCtx, args: ResumeWorkflowArgs) {
    const execution = await ctx.runQuery(this.component.executions.getExecution, {
      executionId: args.executionId,
    });

    if (
      !execution ||
      execution.status === "completed" ||
      execution.status === "failed" ||
      execution.status === "interrupted"
    ) {
      return;
    }

    await ctx.scheduler.runAfter(0, this.component.runner.run as any, {
      executionId: args.executionId,
      generation: execution.generation,
    });
  }

  async listExecutions(
    ctx: QueryRunCtx,
    args?: {
      workflowName?: string;
      status?:
        | "pending"
        | "running"
        | "suspended"
        | "completed"
        | "failed"
        | "interrupted";
      tenantId?: string;
      startedAfter?: number;
      startedBefore?: number;
      limit?: number;
      cursorStartedAt?: number;
      cursorExecutionId?: string;
      order?: "asc" | "desc";
    },
  ) {
    return await ctx.runQuery(this.component.dashboard.listExecutions, {
      workflowName: args?.workflowName,
      status: args?.status,
      tenantId: args?.tenantId,
      startedAfter: args?.startedAfter,
      startedBefore: args?.startedBefore,
      limit: args?.limit,
      cursorStartedAt: args?.cursorStartedAt,
      cursorExecutionId: args?.cursorExecutionId,
      order: args?.order,
    });
  }

  async getExecution(ctx: QueryRunCtx, executionId: string) {
    return await ctx.runQuery(this.component.dashboard.getExecution, {
      executionId,
    });
  }

  async listExecutionSteps(
    ctx: QueryRunCtx,
    args: {
      executionId: string;
      state?: "started" | "suspended" | "completed" | "failed" | "canceled";
      limit?: number;
      afterStepNumber?: number;
    },
  ) {
    return await ctx.runQuery(this.component.dashboard.listExecutionSteps, args);
  }

  async listExecutionSpans(
    ctx: QueryRunCtx,
    args: {
      executionId: string;
      kind?: "workflow" | "activity" | "deferred" | "clock" | "system";
      status?: "started" | "ended";
      limit?: number;
      afterStartTime?: number;
    },
  ) {
    return await ctx.runQuery(this.component.dashboard.listExecutionSpans, args);
  }

  async listExecutionLogs(
    ctx: QueryRunCtx,
    args: {
      executionId: string;
      level?: "debug" | "info" | "warn" | "error";
      source?: "workflow" | "activity" | "engine" | "system";
      spanId?: string;
      limit?: number;
      afterTimestamp?: number;
      order?: "asc" | "desc";
    },
  ) {
    return await ctx.runQuery(this.component.dashboard.listExecutionLogs, args);
  }

  async getConfig(ctx: QueryRunCtx) {
    return await ctx.runQuery(this.component.config.getConfig, {});
  }

  async setConfig(
    ctx: MutationRunCtx,
    args: {
      maxInlineBytes?: number;
      maxLogDataBytes?: number;
      maxSpanAttrBytes?: number;
      retentionDays?: number;
      defaultLogLevel?: "debug" | "info" | "warn" | "error";
    },
  ) {
    return await ctx.runMutation(this.component.config.setConfig, args);
  }

  async cleanup(
    ctx: MutationRunCtx,
    args?: {
      retentionDays?: number;
      limit?: number;
    },
  ) {
    return await ctx.runMutation(
      this.component.cleanup.cleanupOldExecutions,
      args ?? {},
    );
  }
}
