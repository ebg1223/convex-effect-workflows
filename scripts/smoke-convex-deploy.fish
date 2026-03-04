#!/usr/bin/env fish

# End-to-end smoke test for the deploy-safe Convex example.
#
# What it does:
# 1) Builds the package
# 2) Pushes functions once to the configured deployment
# 3) Starts one workflow execution
# 4) Polls until terminal status
# 5) Prints execution detail and latest execution list

function fail
    echo "❌ $argv" 1>&2
    exit 1
end

if not type -q jq
    fail "jq is required. Install jq and re-run."
end

set -l script_path (status --current-filename)
set -l script_dir (cd (dirname $script_path); pwd)
set -l repo_root (cd "$script_dir/.."; pwd)

cd "$repo_root"; or fail "Unable to cd to repo root: $repo_root"

echo "==> Repo root: $repo_root"
echo "==> bun run build"
bun run build; or fail "Build failed"

echo "==> bunx convex dev --once --typecheck-components"
# This will use existing deployment config; first run may prompt interactively.
bunx convex dev --once --typecheck-components; or fail "Convex push failed"

set -l ORDER_ID
if test (count $argv) -ge 1
    set ORDER_ID $argv[1]
else
    set ORDER_ID "ord_"(date +%s)
end

echo "==> Starting workflow: orderId=$ORDER_ID"
set -l EXEC_ID (bunx convex run --push orderWorkflow:startOrder "{\"orderId\":\"$ORDER_ID\"}" | string trim -c '"')

if test -z "$EXEC_ID"
    fail "Did not get executionId from startOrder"
end

echo "==> executionId=$EXEC_ID"

echo "==> Polling execution status"
set -l TERMINAL 0
set -l FINAL_STATUS ""
for i in (seq 1 30)
    set -l DETAIL (bunx convex run orderWorkflow:getOrderExecution "{\"executionId\":\"$EXEC_ID\"}")
    set -l STATUS (echo $DETAIL | jq -r '.execution.status // "missing"')
    echo "attempt=$i status=$STATUS"

    if contains -- $STATUS completed failed interrupted
        set TERMINAL 1
        set FINAL_STATUS $STATUS
        echo "==> Final execution detail"
        echo $DETAIL | jq
        break
    end

    sleep 1
end

if test $TERMINAL -ne 1
    fail "Execution did not reach a terminal state within polling window"
end

echo "==> Latest executions"
bunx convex run orderWorkflow:listOrderExecutions '{"limit":10}' | jq

if test "$FINAL_STATUS" != "completed"
    fail "Smoke test reached terminal status '$FINAL_STATUS' (expected 'completed')"
end

echo "✅ Smoke test finished (completed)"
