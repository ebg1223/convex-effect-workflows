import type * as Activity from "@effect/workflow/Activity";
import type * as Workflow from "@effect/workflow/Workflow";
import type * as Effect from "effect/Effect";
import type { WorkflowEngine, WorkflowInstance } from "@effect/workflow/WorkflowEngine";

export type WorkflowExecute = (
  payload: object,
  executionId: string,
) => Effect.Effect<unknown, unknown, WorkflowInstance | WorkflowEngine>;

const workflows = new Map<string, { workflow: Workflow.Any; execute: WorkflowExecute }>();
const activities = new Map<string, Activity.Any>();

export function registerWorkflow(workflow: Workflow.Any, execute: WorkflowExecute) {
  workflows.set(workflow.name, { workflow, execute });
}

export function getWorkflow(name: string) {
  return workflows.get(name);
}

export function registerActivity(activity: Activity.Any) {
  activities.set(activity.name, activity);
}

export function getActivity(name: string) {
  return activities.get(name);
}

export function listRegistered() {
  return {
    workflows: [...workflows.keys()],
    activities: [...activities.keys()],
  };
}
