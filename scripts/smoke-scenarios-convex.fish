#!/usr/bin/env fish

# Live scenario smoke suite for stress-style workflows.
#
# Covers:
# - retry-then-success
# - forced-failure
# - durable-sleep
#
# Usage:
#   ./scripts/smoke-scenarios-convex.fish
#   ./scripts/smoke-scenarios-convex.fish --skip-push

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

function poll_execution --argument-names exec_id expected_status max_attempts sleep_sec
    set -l saw_suspended 0
    for i in (seq 1 $max_attempts)
        set -l payload (printf '{"executionId":"%s"}' "$exec_id")
        set -l detail (bunx convex run scenarioWorkflow:getScenarioExecution "$payload")
        set -l exec_status (printf '%s\n' "$detail" | jq -r '.execution.status // "missing"')
        echo "  poll attempt=$i status=$exec_status" 1>&2

        if test "$exec_status" = "suspended"
            set saw_suspended 1
        end

        if contains -- $exec_status completed failed interrupted
            if test "$exec_status" != "$expected_status"
                printf '%s\n' "$detail" | jq
                fail "Execution $exec_id ended as '$exec_status' (expected '$expected_status')"
            end
            echo "$detail"
            return 0
        end

        sleep $sleep_sec
    end

    fail "Execution $exec_id did not reach terminal status within polling window"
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

if test $SKIP_PUSH -eq 0
    echo "==> Build + push latest code"
    bun run build; or fail "Build failed"
    bunx convex dev --once --typecheck-components; or fail "Convex push failed"
else
    echo "==> Skipping build/push (--skip-push)"
end

# -----------------------------------------------------------------------------
# Retry-then-success scenario
# -----------------------------------------------------------------------------
set -l RETRY_ID "retry_"(date +%s)
set -l RETRY_PAYLOAD (printf '{"id":"%s"}' "$RETRY_ID")

echo "==> Start retry-then-success scenario: id=$RETRY_ID"
set -l RETRY_EXEC_ID (bunx convex run --push scenarioWorkflow:startRetryThenSuccess "$RETRY_PAYLOAD" | string trim -c '"')
test -n "$RETRY_EXEC_ID"; or fail "startRetryThenSuccess returned empty executionId"

echo "==> Poll retry execution: $RETRY_EXEC_ID"
set -l RETRY_DETAIL (poll_execution "$RETRY_EXEC_ID" "completed" 40 1)
assert_jq "$RETRY_DETAIL" '.execution.resultKind == "success"' "Retry scenario should succeed"
assert_jq "$RETRY_DETAIL" '.execution.resultPreview.status == "recovered"' "Retry scenario should return recovered status"
assert_jq "$RETRY_DETAIL" '.execution.resultPreview.attempts >= 2' "Retry scenario should complete after retry"

# -----------------------------------------------------------------------------
# Forced-failure scenario
# -----------------------------------------------------------------------------
set -l FAIL_ID "fail_"(date +%s)
set -l FAIL_PAYLOAD (printf '{"id":"%s"}' "$FAIL_ID")

echo "==> Start forced-failure scenario: id=$FAIL_ID"
set -l FAIL_EXEC_ID (bunx convex run scenarioWorkflow:startForcedFailure "$FAIL_PAYLOAD" | string trim -c '"')
test -n "$FAIL_EXEC_ID"; or fail "startForcedFailure returned empty executionId"

echo "==> Poll failure execution: $FAIL_EXEC_ID"
set -l FAIL_DETAIL (poll_execution "$FAIL_EXEC_ID" "failed" 40 1)
assert_jq "$FAIL_DETAIL" '.execution.resultKind == "failure"' "Forced-failure scenario should end in failure"
assert_jq "$FAIL_DETAIL" '.execution.error | test("forced failure"; "i")' "Failure scenario should include forced failure message"

# -----------------------------------------------------------------------------
# Durable-sleep scenario
# -----------------------------------------------------------------------------
set -l SLEEP_ID "sleep_"(date +%s)
set -l SLEEP_MS 2500
set -l SLEEP_PAYLOAD (printf '{"id":"%s"}' "$SLEEP_ID")

echo "==> Start sleep scenario: id=$SLEEP_ID"
set -l SLEEP_EXEC_ID (bunx convex run scenarioWorkflow:startSleepThenSuccess "$SLEEP_PAYLOAD" | string trim -c '"')
test -n "$SLEEP_EXEC_ID"; or fail "startSleepThenSuccess returned empty executionId"

echo "==> Poll sleep execution: $SLEEP_EXEC_ID"
set -l SAW_SUSPENDED 0
set -l SLEEP_DETAIL ""
for i in (seq 1 50)
    set -l payload (printf '{"executionId":"%s"}' "$SLEEP_EXEC_ID")
    set -l detail (bunx convex run scenarioWorkflow:getScenarioExecution "$payload")
    set -l exec_status (printf '%s\n' "$detail" | jq -r '.execution.status // "missing"')
    echo "  poll attempt=$i status=$exec_status"

    if test "$exec_status" = "suspended"
        set SAW_SUSPENDED 1
    end

    if contains -- $exec_status completed failed interrupted
        if test "$exec_status" != "completed"
            printf '%s\n' "$detail" | jq
            fail "Sleep scenario ended as '$exec_status' (expected completed)"
        end
        set SLEEP_DETAIL "$detail"
        break
    end

    sleep 1
end

test -n "$SLEEP_DETAIL"; or fail "Sleep scenario did not reach terminal status"
test $SAW_SUSPENDED -eq 1; or fail "Sleep scenario never entered suspended state"
assert_jq "$SLEEP_DETAIL" '.execution.resultKind == "success"' "Sleep scenario should succeed"
assert_jq "$SLEEP_DETAIL" ".execution.resultPreview.sleptMs == $SLEEP_MS" "Sleep scenario should report sleptMs"

# -----------------------------------------------------------------------------
# List queries for scenario workflows
# -----------------------------------------------------------------------------
echo "==> Scenario list query sanity"
set -l RETRY_LIST (bunx convex run scenarioWorkflow:listRetryThenSuccessExecutions '{"limit":5}')
assert_jq "$RETRY_LIST" '.page | length >= 1' "Retry list should return at least one execution"

set -l SLEEP_LIST (bunx convex run scenarioWorkflow:listSleepThenSuccessExecutions '{"limit":5}')
assert_jq "$SLEEP_LIST" '.page | length >= 1' "Sleep list should return at least one execution"

set -l FAIL_LIST (bunx convex run scenarioWorkflow:listForcedFailureExecutions '{"limit":5}')
assert_jq "$FAIL_LIST" '.page | length >= 1' "Failure list should return at least one execution"

echo "✅ Scenario smoke suite passed"
echo "   retryExecId=$RETRY_EXEC_ID"
echo "   failExecId=$FAIL_EXEC_ID"
echo "   sleepExecId=$SLEEP_EXEC_ID"
