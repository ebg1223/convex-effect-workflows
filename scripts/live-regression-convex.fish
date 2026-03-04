#!/usr/bin/env fish

# Broader live regression suite against a real Convex deployment.
#
# Requires:
# - deployment configured in this repo (convex.json + .env.local)
# - jq installed
#
# Usage:
#   ./scripts/live-regression-convex.fish
#   ./scripts/live-regression-convex.fish --skip-push

function fail
    echo "❌ $argv" 1>&2
    exit 1
end

function assert_jq --argument-names json expr msg
    printf '%s\n' "$json" | jq -e "$expr" >/dev/null
    or begin
        echo "❌ $msg" 1>&2
        printf '%s\n' "$json" | jq
        exit 1
    end
end

if not type -q jq
    fail "jq is required. Install jq and rerun."
end

set -l SKIP_PUSH 0
if test (count $argv) -gt 0
    if test "$argv[1]" = "--skip-push"
        set SKIP_PUSH 1
    else
        fail "Unknown arg: $argv[1] (supported: --skip-push)"
    end
end

set -l script_path (status --current-filename)
set -l script_dir (cd (dirname $script_path); pwd)
set -l repo_root (cd "$script_dir/.."; pwd)
cd "$repo_root"; or fail "Unable to cd to repo root: $repo_root"

echo "==> Repo root: $repo_root"
if test $SKIP_PUSH -eq 0
    echo "==> Build + push latest code"
    bun run build; or fail "Build failed"
    bunx convex dev --once --typecheck-components; or fail "Convex push failed"
else
    echo "==> Skipping build/push (--skip-push)"
end

# ----------------------------------------------------------------------------
# 1) Start workflow and validate successful completion
# ----------------------------------------------------------------------------
set -l ORDER_ID "ord_live_"(date +%s)
set -l START_PAYLOAD (printf '{"orderId":"%s"}' "$ORDER_ID")

echo "==> Start workflow (orderId=$ORDER_ID)"
set -l EXEC_ID (bunx convex run --push orderWorkflow:startOrder "$START_PAYLOAD" | string trim -c '"')
test -n "$EXEC_ID"; or fail "startOrder returned empty executionId"
echo "==> executionId=$EXEC_ID"

set -l FINAL_DETAIL ""
set -l FINAL_STATUS ""
for i in (seq 1 30)
    set -l DETAIL_PAYLOAD (printf '{"executionId":"%s"}' "$EXEC_ID")
    set -l DETAIL (bunx convex run orderWorkflow:getOrderExecution "$DETAIL_PAYLOAD")
    set -l STATUS (printf '%s\n' "$DETAIL" | jq -r '.execution.status // "missing"')
    echo "attempt=$i status=$STATUS"

    if contains -- $STATUS completed failed interrupted
        set FINAL_DETAIL "$DETAIL"
        set FINAL_STATUS "$STATUS"
        break
    end

    sleep 1
end

test -n "$FINAL_STATUS"; or fail "Execution did not reach a terminal status"
test "$FINAL_STATUS" = "completed"; or begin
    printf '%s\n' "$FINAL_DETAIL" | jq
    fail "Execution ended as '$FINAL_STATUS'"
end

assert_jq "$FINAL_DETAIL" '.execution.resultKind == "success"' "Expected resultKind=success"
assert_jq "$FINAL_DETAIL" ".execution.resultPreview.status == \"processed:$ORDER_ID\"" "Unexpected resultPreview.status"
assert_jq "$FINAL_DETAIL" '(.steps | length) >= 2' "Expected at least 2 steps"
assert_jq "$FINAL_DETAIL" 'all(.steps[]; .state == "completed")' "Expected all steps completed"
assert_jq "$FINAL_DETAIL" '(.spans | length) >= 2' "Expected at least 2 spans"

# ----------------------------------------------------------------------------
# 2) Idempotency check (same orderId => same executionId)
# ----------------------------------------------------------------------------
set -l IDEMP_ORDER "ord_idemp_"(date +%s)
set -l IDEMP_PAYLOAD (printf '{"orderId":"%s"}' "$IDEMP_ORDER")

echo "==> Idempotency check (orderId=$IDEMP_ORDER)"
set -l FIRST (bunx convex run orderWorkflow:startOrder "$IDEMP_PAYLOAD" | string trim -c '"')
set -l SECOND (bunx convex run orderWorkflow:startOrder "$IDEMP_PAYLOAD" | string trim -c '"')

test "$FIRST" = "$SECOND"; or fail "Idempotency failed: first=$FIRST second=$SECOND"
echo "==> idempotency OK (executionId=$FIRST)"

# ----------------------------------------------------------------------------
# 3) Dashboard cursor pagination sanity (component API)
# ----------------------------------------------------------------------------
echo "==> Dashboard pagination sanity"
set -l PAGE1 (bunx convex run --component effectWorkflows dashboard:listExecutions '{"workflowName":"processOrder","limit":1,"order":"desc"}')
assert_jq "$PAGE1" '(.page | length) == 1' "Expected first page length=1"

set -l PAGE1_DONE (printf '%s\n' "$PAGE1" | jq -r '.isDone')
if test "$PAGE1_DONE" = "false"
    set -l CUR_STARTED (printf '%s\n' "$PAGE1" | jq -r '.cursor.startedAt')
    set -l CUR_EXEC (printf '%s\n' "$PAGE1" | jq -r '.cursor.executionId')
    set -l PAGE2_PAYLOAD (printf '{"workflowName":"processOrder","limit":1,"order":"desc","cursorStartedAt":%s,"cursorExecutionId":"%s"}' "$CUR_STARTED" "$CUR_EXEC")
    set -l PAGE2 (bunx convex run --component effectWorkflows dashboard:listExecutions "$PAGE2_PAYLOAD")
    assert_jq "$PAGE2" '(.page | length) >= 1' "Expected second page to have at least 1 entry"
    set -l P1_ID (printf '%s\n' "$PAGE1" | jq -r '.page[0].executionId')
    set -l P2_ID (printf '%s\n' "$PAGE2" | jq -r '.page[0].executionId')
    test "$P1_ID" != "$P2_ID"; or fail "Cursor pagination duplicate row returned"
end

# ----------------------------------------------------------------------------
# 4) Metrics sanity (component API)
# ----------------------------------------------------------------------------
echo "==> Metrics sanity"
set -l METRICS (bunx convex run --component effectWorkflows dashboard:executionMetrics '{"workflowName":"processOrder"}')
assert_jq "$METRICS" '.total >= 1' "Expected metrics.total >= 1"
assert_jq "$METRICS" '.completed >= 1' "Expected metrics.completed >= 1"

# ----------------------------------------------------------------------------
# 5) Internal interrupt path sanity (component API)
# ----------------------------------------------------------------------------
set -l INT_EXEC "exec_interrupt_"(date +%s)
set -l CREATE_PAYLOAD (printf '{"workflowName":"interruptWorkflow","executionId":"%s","payload":{}}' "$INT_EXEC")

echo "==> Interrupt path sanity (executionId=$INT_EXEC)"
set -l CREATE_RES (bunx convex run --component effectWorkflows executions:createExecution "$CREATE_PAYLOAD")
assert_jq "$CREATE_RES" '.created == true' "Expected createExecution.created=true"

set -l INT_PAYLOAD (printf '{"executionId":"%s","reason":"live-regression"}' "$INT_EXEC")
bunx convex run --component effectWorkflows executions:interruptExecution "$INT_PAYLOAD" >/dev/null

set -l GET_INT_PAYLOAD (printf '{"executionId":"%s"}' "$INT_EXEC")
set -l INT_EXEC_DOC (bunx convex run --component effectWorkflows executions:getExecution "$GET_INT_PAYLOAD")
assert_jq "$INT_EXEC_DOC" '.status == "interrupted"' "Expected interrupted execution status"

# ----------------------------------------------------------------------------
# 6) Logs/spans/steps filters on completed execution (component API)
# ----------------------------------------------------------------------------
echo "==> Logs/spans/steps filter sanity"
set -l LOGS_PAYLOAD (printf '{"executionId":"%s","source":"activity","limit":10}' "$EXEC_ID")
set -l FILTERED_LOGS (bunx convex run --component effectWorkflows dashboard:listExecutionLogs "$LOGS_PAYLOAD")
assert_jq "$FILTERED_LOGS" '(.page | length) >= 2' "Expected >=2 activity logs"
assert_jq "$FILTERED_LOGS" 'all(.page[]; .source == "activity")' "Expected all logs source=activity"

set -l STEPS_PAYLOAD (printf '{"executionId":"%s","state":"completed","limit":10}' "$EXEC_ID")
set -l FILTERED_STEPS (bunx convex run --component effectWorkflows dashboard:listExecutionSteps "$STEPS_PAYLOAD")
assert_jq "$FILTERED_STEPS" '(.page | length) >= 2' "Expected >=2 completed steps"
assert_jq "$FILTERED_STEPS" 'all(.page[]; .state == "completed")' "Expected all filtered steps completed"

set -l SPANS_PAYLOAD (printf '{"executionId":"%s","kind":"activity","status":"ended","limit":10}' "$EXEC_ID")
set -l FILTERED_SPANS (bunx convex run --component effectWorkflows dashboard:listExecutionSpans "$SPANS_PAYLOAD")
assert_jq "$FILTERED_SPANS" '(.page | length) >= 2' "Expected >=2 ended activity spans"
assert_jq "$FILTERED_SPANS" 'all(.page[]; .status == "ended")' "Expected all filtered spans ended"

echo "✅ Live regression suite passed"
echo "   - executionId: $EXEC_ID"
echo "   - idempotent executionId: $FIRST"
echo "   - interrupted executionId: $INT_EXEC"
