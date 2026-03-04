/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as orderWorkflow from "../orderWorkflow.js";
import type * as scenarioWorkflow from "../scenarioWorkflow.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  orderWorkflow: typeof orderWorkflow;
  scenarioWorkflow: typeof scenarioWorkflow;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  effectWorkflows: {
    activityCompletions: {
      completionExists: FunctionReference<
        "query",
        "internal",
        { workId: string },
        boolean
      >;
      getActivityCompletion: FunctionReference<
        "query",
        "internal",
        { workId: string },
        any | null
      >;
      internalCreateActivityCompletion: FunctionReference<
        "mutation",
        "internal",
        { executionId: string; stepNumber: number; workId: string },
        null
      >;
      recordCompletion: FunctionReference<
        "mutation",
        "internal",
        { executionId: string; stepNumber: number; workId: string },
        boolean
      >;
    };
    cleanup: {
      cleanupOldExecutions: FunctionReference<
        "mutation",
        "internal",
        { limit?: number; retentionDays?: number },
        { deletedCount: number; hasMore: boolean }
      >;
    };
    clocks: {
      scheduleDeferredWake: FunctionReference<
        "mutation",
        "internal",
        {
          deferredName: string;
          delayMs: number;
          executionId: string;
          exit?: any;
        },
        string
      >;
    };
    config: {
      getConfig: FunctionReference<
        "query",
        "internal",
        {},
        {
          defaultLogLevel: "debug" | "info" | "warn" | "error";
          maxInlineBytes: number;
          maxLogDataBytes: number;
          maxSpanAttrBytes: number;
          retentionDays: number;
        }
      >;
      setConfig: FunctionReference<
        "mutation",
        "internal",
        {
          defaultLogLevel?: "debug" | "info" | "warn" | "error";
          maxInlineBytes?: number;
          maxLogDataBytes?: number;
          maxSpanAttrBytes?: number;
          retentionDays?: number;
        },
        {
          defaultLogLevel: "debug" | "info" | "warn" | "error";
          maxInlineBytes: number;
          maxLogDataBytes: number;
          maxSpanAttrBytes: number;
          retentionDays: number;
        }
      >;
    };
    dashboard: {
      executionMetrics: FunctionReference<
        "query",
        "internal",
        {
          startedAfter?: number;
          startedBefore?: number;
          workflowName?: string;
        },
        {
          active: number;
          avgDurationMs: number;
          completed: number;
          failed: number;
          interrupted: number;
          p50DurationMs: number;
          p95DurationMs: number;
          successRate: number;
          total: number;
        }
      >;
      getExecution: FunctionReference<
        "query",
        "internal",
        { executionId: string },
        {
          execution: {
            _creationTime: number;
            _id: string;
            completedAt?: number;
            error?: string;
            executionId: string;
            generation: number;
            lastResumedAt?: number;
            lastSuspendedAt?: number;
            parentExecutionId?: string;
            payloadPreview?: any;
            payloadRef?: string;
            payloadSize: number;
            resultKind?: "success" | "failure";
            resultPreview?: any;
            resultRef?: string;
            runnerHandle?: string;
            startedAt: number;
            status:
              | "pending"
              | "running"
              | "suspended"
              | "completed"
              | "failed"
              | "interrupted";
            tenantId?: string;
            traceId: string;
            workflowName: string;
          };
          logs: Array<{
            _creationTime: number;
            _id: string;
            data?: any;
            executionId: string;
            level: "debug" | "info" | "warn" | "error";
            message: string;
            source: "workflow" | "activity" | "engine" | "system";
            spanId?: string;
            stepNumber?: number;
            timestamp: number;
            traceId?: string;
          }>;
          spans: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            attributes?: any;
            endTime?: number;
            error?: string;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize?: number;
            kind: "workflow" | "activity" | "deferred" | "clock" | "system";
            name: string;
            outputPreview?: any;
            outputRef?: string;
            outputSize?: number;
            parentSpanId?: string;
            spanId: string;
            startTime: number;
            status: "started" | "ended";
            stepNumber?: number;
            traceId: string;
          }>;
          steps: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            completedAt?: number;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize: number;
            kind:
              | "activity"
              | "deferred"
              | "clock"
              | "nestedWorkflow"
              | "system";
            name: string;
            resumeToken?: string;
            runResult?:
              | { kind: "success"; valuePreview?: any; valueRef?: string }
              | {
                  error: string;
                  kind: "failed";
                  valuePreview?: any;
                  valueRef?: string;
                }
              | { kind: "canceled" };
            signature: {
              attempt?: number;
              kind:
                | "activity"
                | "deferred"
                | "clock"
                | "nestedWorkflow"
                | "system";
              opName: string;
              scheduleMeta?: any;
              schemaVersion?: number;
            };
            spanId?: string;
            startedAt: number;
            state:
              | "started"
              | "suspended"
              | "completed"
              | "failed"
              | "canceled";
            stepNumber: number;
            workId?: string;
          }>;
        } | null
      >;
      listExecutionLogs: FunctionReference<
        "query",
        "internal",
        {
          afterLogId?: string;
          afterTimestamp?: number;
          executionId: string;
          level?: "debug" | "info" | "warn" | "error";
          limit?: number;
          order?: "asc" | "desc";
          source?: "workflow" | "activity" | "engine" | "system";
          spanId?: string;
        },
        {
          cursor: { logId: string; timestamp: number } | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            data?: any;
            executionId: string;
            level: "debug" | "info" | "warn" | "error";
            message: string;
            source: "workflow" | "activity" | "engine" | "system";
            spanId?: string;
            stepNumber?: number;
            timestamp: number;
            traceId?: string;
          }>;
        }
      >;
      listExecutions: FunctionReference<
        "query",
        "internal",
        {
          cursorExecutionId?: string;
          cursorStartedAt?: number;
          limit?: number;
          order?: "asc" | "desc";
          startedAfter?: number;
          startedBefore?: number;
          status?:
            | "pending"
            | "running"
            | "suspended"
            | "completed"
            | "failed"
            | "interrupted";
          tenantId?: string;
          workflowName?: string;
        },
        {
          cursor: { executionId: string; startedAt: number } | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            completedAt?: number;
            error?: string;
            executionId: string;
            generation: number;
            lastResumedAt?: number;
            lastSuspendedAt?: number;
            parentExecutionId?: string;
            payloadPreview?: any;
            payloadRef?: string;
            payloadSize: number;
            resultKind?: "success" | "failure";
            resultPreview?: any;
            resultRef?: string;
            runnerHandle?: string;
            startedAt: number;
            status:
              | "pending"
              | "running"
              | "suspended"
              | "completed"
              | "failed"
              | "interrupted";
            tenantId?: string;
            traceId: string;
            workflowName: string;
          }>;
        }
      >;
      listExecutionSpans: FunctionReference<
        "query",
        "internal",
        {
          afterSpanId?: string;
          afterStartTime?: number;
          executionId: string;
          kind?: "workflow" | "activity" | "deferred" | "clock" | "system";
          limit?: number;
          status?: "started" | "ended";
        },
        {
          cursor: { spanId: string; startTime: number } | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            attributes?: any;
            endTime?: number;
            error?: string;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize?: number;
            kind: "workflow" | "activity" | "deferred" | "clock" | "system";
            name: string;
            outputPreview?: any;
            outputRef?: string;
            outputSize?: number;
            parentSpanId?: string;
            spanId: string;
            startTime: number;
            status: "started" | "ended";
            stepNumber?: number;
            traceId: string;
          }>;
        }
      >;
      listExecutionSteps: FunctionReference<
        "query",
        "internal",
        {
          afterStepNumber?: number;
          executionId: string;
          limit?: number;
          state?: "started" | "suspended" | "completed" | "failed" | "canceled";
        },
        {
          cursor: number | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            completedAt?: number;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize: number;
            kind:
              | "activity"
              | "deferred"
              | "clock"
              | "nestedWorkflow"
              | "system";
            name: string;
            resumeToken?: string;
            runResult?:
              | { kind: "success"; valuePreview?: any; valueRef?: string }
              | {
                  error: string;
                  kind: "failed";
                  valuePreview?: any;
                  valueRef?: string;
                }
              | { kind: "canceled" };
            signature: {
              attempt?: number;
              kind:
                | "activity"
                | "deferred"
                | "clock"
                | "nestedWorkflow"
                | "system";
              opName: string;
              scheduleMeta?: any;
              schemaVersion?: number;
            };
            spanId?: string;
            startedAt: number;
            state:
              | "started"
              | "suspended"
              | "completed"
              | "failed"
              | "canceled";
            stepNumber: number;
            workId?: string;
          }>;
        }
      >;
    };
    deferreds: {
      completeDeferred: FunctionReference<
        "mutation",
        "internal",
        { deferredName: string; executionId: string; exit: any },
        null
      >;
      createDeferred: FunctionReference<
        "mutation",
        "internal",
        { deferredName: string; executionId: string },
        null
      >;
      deferredDone: FunctionReference<
        "mutation",
        "internal",
        { deferredName: string; executionId: string; exit: any },
        { changed: boolean }
      >;
      deferredResult: FunctionReference<
        "query",
        "internal",
        { deferredName: string; executionId: string },
        any
      >;
      registerDeferred: FunctionReference<
        "mutation",
        "internal",
        { deferredName: string; executionId: string },
        null
      >;
    };
    executions: {
      completeExecution: FunctionReference<
        "mutation",
        "internal",
        {
          error?: string;
          executionId: string;
          generation: number;
          kind: "success" | "failure";
          result?: any;
        },
        { changed: boolean }
      >;
      createExecution: FunctionReference<
        "mutation",
        "internal",
        {
          executionId: string;
          parentExecutionId?: string;
          payload: any;
          runnerHandle?: string;
          tenantId?: string;
          traceId?: string;
          workflowName: string;
        },
        { created: boolean; executionId: string }
      >;
      getExecution: FunctionReference<
        "query",
        "internal",
        { executionId: string },
        any
      >;
      internalPatchExecution: FunctionReference<
        "mutation",
        "internal",
        { executionId: string; startedAt: number },
        null
      >;
      interruptExecution: FunctionReference<
        "mutation",
        "internal",
        { executionId: string; reason?: string },
        { generation: number }
      >;
      setExecutionRunning: FunctionReference<
        "mutation",
        "internal",
        { executionId: string; generation: number },
        { changed: boolean }
      >;
      setExecutionSuspended: FunctionReference<
        "mutation",
        "internal",
        { executionId: string; generation: number },
        { changed: boolean }
      >;
    };
    journalSteps: {
      appendJournalStep: FunctionReference<
        "mutation",
        "internal",
        {
          attempt?: number;
          executionId: string;
          input: any;
          kind: "activity" | "deferred" | "clock" | "nestedWorkflow" | "system";
          name: string;
          signature: {
            attempt?: number;
            kind:
              | "activity"
              | "deferred"
              | "clock"
              | "nestedWorkflow"
              | "system";
            opName: string;
            scheduleMeta?: any;
            schemaVersion?: number;
          };
          spanId?: string;
          stepNumber: number;
        },
        any
      >;
      assertReplayStepSignature: FunctionReference<
        "query",
        "internal",
        {
          executionId: string;
          expectedSignature: {
            attempt?: number;
            kind:
              | "activity"
              | "deferred"
              | "clock"
              | "nestedWorkflow"
              | "system";
            opName: string;
            scheduleMeta?: any;
            schemaVersion?: number;
          };
          stepNumber: number;
        },
        any
      >;
      completeJournalStep: FunctionReference<
        "mutation",
        "internal",
        {
          executionId: string;
          runResult:
            | { kind: "success"; valuePreview?: any; valueRef?: string }
            | {
                error: string;
                kind: "failed";
                valuePreview?: any;
                valueRef?: string;
              }
            | { kind: "canceled" };
          stepNumber: number;
        },
        { changed: boolean }
      >;
      failJournalStep: FunctionReference<
        "mutation",
        "internal",
        { error: string; executionId: string; stepNumber: number },
        { changed: boolean }
      >;
      getJournalStep: FunctionReference<
        "query",
        "internal",
        { executionId: string; stepNumber: number },
        any
      >;
      listJournalSteps: FunctionReference<
        "query",
        "internal",
        {
          afterStepNumber?: number;
          executionId: string;
          limit: number;
          state?: "started" | "suspended" | "completed" | "failed" | "canceled";
        },
        any
      >;
      loadJournalForExecution: FunctionReference<
        "query",
        "internal",
        { executionId: string },
        any
      >;
      suspendJournalStep: FunctionReference<
        "mutation",
        "internal",
        {
          executionId: string;
          resumeToken?: string;
          stepNumber: number;
          workId: string;
        },
        { changed: boolean }
      >;
    };
    logs: {
      appendLog: FunctionReference<
        "mutation",
        "internal",
        {
          data?: any;
          executionId: string;
          level: "debug" | "info" | "warn" | "error";
          message: string;
          source: "workflow" | "activity" | "engine" | "system";
          spanId?: string;
          stepNumber?: number;
          timestamp?: number;
          traceId?: string;
        },
        null
      >;
      createLog: FunctionReference<
        "mutation",
        "internal",
        {
          executionId: string;
          level: "debug" | "info" | "warn" | "error";
          message: string;
          source: "workflow" | "activity" | "engine" | "system";
          spanId?: string;
          stepNumber?: number;
          timestamp: number;
          traceId?: string;
        },
        null
      >;
      listExecutionLogs: FunctionReference<
        "query",
        "internal",
        {
          afterTimestamp?: number;
          executionId: string;
          level?: "debug" | "info" | "warn" | "error";
          limit: number;
          source?: "workflow" | "activity" | "engine" | "system";
          spanId?: string;
        },
        any
      >;
      listSpanLogs: FunctionReference<
        "query",
        "internal",
        { afterTimestamp?: number; limit: number; spanId: string },
        any
      >;
    };
    onComplete: {
      handleActivityCompletion: FunctionReference<
        "mutation",
        "internal",
        {
          context: {
            executionId: string;
            generation: number;
            spanId?: string;
            stepNumber: number;
          };
          result:
            | { kind: "success"; returnValue: any }
            | { error: string; kind: "failed" }
            | { kind: "canceled" };
          workId: string;
        },
        { processed: boolean; resumed: boolean; stale: boolean }
      >;
    };
    payloads: {
      createPayload: FunctionReference<
        "mutation",
        "internal",
        {
          data: any;
          kind:
            | "executionPayload"
            | "stepInput"
            | "stepOutput"
            | "deferredExit"
            | "spanInput"
            | "spanOutput"
            | "logData";
        },
        string
      >;
      getPayload: FunctionReference<
        "query",
        "internal",
        { payloadId: string },
        any
      >;
    };
    queries: {
      executionMetrics: FunctionReference<
        "query",
        "internal",
        {
          startedAfter?: number;
          startedBefore?: number;
          workflowName?: string;
        },
        {
          active: number;
          avgDurationMs: number;
          completed: number;
          failed: number;
          interrupted: number;
          p50DurationMs: number;
          p95DurationMs: number;
          successRate: number;
          total: number;
        }
      >;
      getExecution: FunctionReference<
        "query",
        "internal",
        { executionId: string },
        {
          execution: {
            _creationTime: number;
            _id: string;
            completedAt?: number;
            error?: string;
            executionId: string;
            generation: number;
            lastResumedAt?: number;
            lastSuspendedAt?: number;
            parentExecutionId?: string;
            payloadPreview?: any;
            payloadRef?: string;
            payloadSize: number;
            resultKind?: "success" | "failure";
            resultPreview?: any;
            resultRef?: string;
            runnerHandle?: string;
            startedAt: number;
            status:
              | "pending"
              | "running"
              | "suspended"
              | "completed"
              | "failed"
              | "interrupted";
            tenantId?: string;
            traceId: string;
            workflowName: string;
          };
          logs: Array<{
            _creationTime: number;
            _id: string;
            data?: any;
            executionId: string;
            level: "debug" | "info" | "warn" | "error";
            message: string;
            source: "workflow" | "activity" | "engine" | "system";
            spanId?: string;
            stepNumber?: number;
            timestamp: number;
            traceId?: string;
          }>;
          spans: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            attributes?: any;
            endTime?: number;
            error?: string;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize?: number;
            kind: "workflow" | "activity" | "deferred" | "clock" | "system";
            name: string;
            outputPreview?: any;
            outputRef?: string;
            outputSize?: number;
            parentSpanId?: string;
            spanId: string;
            startTime: number;
            status: "started" | "ended";
            stepNumber?: number;
            traceId: string;
          }>;
          steps: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            completedAt?: number;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize: number;
            kind:
              | "activity"
              | "deferred"
              | "clock"
              | "nestedWorkflow"
              | "system";
            name: string;
            resumeToken?: string;
            runResult?:
              | { kind: "success"; valuePreview?: any; valueRef?: string }
              | {
                  error: string;
                  kind: "failed";
                  valuePreview?: any;
                  valueRef?: string;
                }
              | { kind: "canceled" };
            signature: {
              attempt?: number;
              kind:
                | "activity"
                | "deferred"
                | "clock"
                | "nestedWorkflow"
                | "system";
              opName: string;
              scheduleMeta?: any;
              schemaVersion?: number;
            };
            spanId?: string;
            startedAt: number;
            state:
              | "started"
              | "suspended"
              | "completed"
              | "failed"
              | "canceled";
            stepNumber: number;
            workId?: string;
          }>;
        } | null
      >;
      listExecutionLogs: FunctionReference<
        "query",
        "internal",
        {
          afterLogId?: string;
          afterTimestamp?: number;
          executionId: string;
          level?: "debug" | "info" | "warn" | "error";
          limit?: number;
          order?: "asc" | "desc";
          source?: "workflow" | "activity" | "engine" | "system";
          spanId?: string;
        },
        {
          cursor: { logId: string; timestamp: number } | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            data?: any;
            executionId: string;
            level: "debug" | "info" | "warn" | "error";
            message: string;
            source: "workflow" | "activity" | "engine" | "system";
            spanId?: string;
            stepNumber?: number;
            timestamp: number;
            traceId?: string;
          }>;
        }
      >;
      listExecutions: FunctionReference<
        "query",
        "internal",
        {
          cursorExecutionId?: string;
          cursorStartedAt?: number;
          limit?: number;
          order?: "asc" | "desc";
          startedAfter?: number;
          startedBefore?: number;
          status?:
            | "pending"
            | "running"
            | "suspended"
            | "completed"
            | "failed"
            | "interrupted";
          tenantId?: string;
          workflowName?: string;
        },
        {
          cursor: { executionId: string; startedAt: number } | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            completedAt?: number;
            error?: string;
            executionId: string;
            generation: number;
            lastResumedAt?: number;
            lastSuspendedAt?: number;
            parentExecutionId?: string;
            payloadPreview?: any;
            payloadRef?: string;
            payloadSize: number;
            resultKind?: "success" | "failure";
            resultPreview?: any;
            resultRef?: string;
            runnerHandle?: string;
            startedAt: number;
            status:
              | "pending"
              | "running"
              | "suspended"
              | "completed"
              | "failed"
              | "interrupted";
            tenantId?: string;
            traceId: string;
            workflowName: string;
          }>;
        }
      >;
      listExecutionSpans: FunctionReference<
        "query",
        "internal",
        {
          afterSpanId?: string;
          afterStartTime?: number;
          executionId: string;
          kind?: "workflow" | "activity" | "deferred" | "clock" | "system";
          limit?: number;
          status?: "started" | "ended";
        },
        {
          cursor: { spanId: string; startTime: number } | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            attributes?: any;
            endTime?: number;
            error?: string;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize?: number;
            kind: "workflow" | "activity" | "deferred" | "clock" | "system";
            name: string;
            outputPreview?: any;
            outputRef?: string;
            outputSize?: number;
            parentSpanId?: string;
            spanId: string;
            startTime: number;
            status: "started" | "ended";
            stepNumber?: number;
            traceId: string;
          }>;
        }
      >;
      listExecutionSteps: FunctionReference<
        "query",
        "internal",
        {
          afterStepNumber?: number;
          executionId: string;
          limit?: number;
          state?: "started" | "suspended" | "completed" | "failed" | "canceled";
        },
        {
          cursor: number | null;
          isDone: boolean;
          page: Array<{
            _creationTime: number;
            _id: string;
            attempt?: number;
            completedAt?: number;
            executionId: string;
            inputPreview?: any;
            inputRef?: string;
            inputSize: number;
            kind:
              | "activity"
              | "deferred"
              | "clock"
              | "nestedWorkflow"
              | "system";
            name: string;
            resumeToken?: string;
            runResult?:
              | { kind: "success"; valuePreview?: any; valueRef?: string }
              | {
                  error: string;
                  kind: "failed";
                  valuePreview?: any;
                  valueRef?: string;
                }
              | { kind: "canceled" };
            signature: {
              attempt?: number;
              kind:
                | "activity"
                | "deferred"
                | "clock"
                | "nestedWorkflow"
                | "system";
              opName: string;
              scheduleMeta?: any;
              schemaVersion?: number;
            };
            spanId?: string;
            startedAt: number;
            state:
              | "started"
              | "suspended"
              | "completed"
              | "failed"
              | "canceled";
            stepNumber: number;
            workId?: string;
          }>;
        }
      >;
    };
    runner: {
      enqueueActivity: FunctionReference<
        "mutation",
        "internal",
        {
          activityName: string;
          activityWorkerHandle: string;
          attempt: number;
          executionId: string;
          generation: number;
          spanId?: string;
          stepNumber: number;
          workflowName: string;
          workpoolOptions?: {
            defaultRetryBehavior?: {
              base: number;
              initialBackoffMs: number;
              maxAttempts: number;
            };
            logLevel?: "DEBUG" | "TRACE" | "INFO" | "REPORT" | "WARN" | "ERROR";
            maxParallelism?: number;
            retryActionsByDefault?: boolean;
          };
        },
        string
      >;
      run: FunctionReference<
        "mutation",
        "internal",
        { executionId: string; generation: number },
        { enqueued: boolean; reason?: string }
      >;
    };
    spans: {
      createSpan: FunctionReference<
        "mutation",
        "internal",
        {
          attempt?: number;
          attributes?: any;
          executionId: string;
          input?: any;
          kind: "workflow" | "activity" | "deferred" | "clock" | "system";
          name: string;
          parentSpanId?: string;
          spanId?: string;
          stepNumber?: number;
          traceId: string;
        },
        { created: boolean; spanId: string }
      >;
      endSpan: FunctionReference<
        "mutation",
        "internal",
        {
          attributes?: any;
          error?: string;
          executionId: string;
          output?: any;
          spanId: string;
        },
        { changed: boolean }
      >;
      getExecutionSpan: FunctionReference<
        "query",
        "internal",
        { executionId: string; spanId: string },
        any
      >;
      internalCreateSpan: FunctionReference<
        "mutation",
        "internal",
        {
          attempt?: number;
          attributes?: any;
          endTime?: number;
          error?: string;
          executionId: string;
          input?: any;
          kind: "workflow" | "activity" | "deferred" | "clock" | "system";
          name: string;
          output?: any;
          parentSpanId?: string;
          spanId?: string;
          startTime: number;
          status: "started" | "ended";
          stepNumber?: number;
          traceId: string;
        },
        { spanId: string }
      >;
      listExecutionSpans: FunctionReference<
        "query",
        "internal",
        {
          afterStartTime?: number;
          executionId: string;
          kind?: "workflow" | "activity" | "deferred" | "clock" | "system";
          limit: number;
          status?: "started" | "ended";
        },
        any
      >;
    };
  };
};
