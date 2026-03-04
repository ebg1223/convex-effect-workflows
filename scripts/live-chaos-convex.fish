#!/usr/bin/env fish

# Live chaos/regression suite for edge-case workflow behavior.
#
# Cases:
# 1) Concurrent idempotency storm (same orderId in parallel)
# 2) Interrupt while suspended
# 3) Resume-after-terminal no-op checks (completed / failed / interrupted)
# 4) Retry-exhaustion failure path
#
# Usage:
#   ./scripts/live-chaos-convex.fish
#   ./scripts/live-chaos-convex.fish --skip-push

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

function poll_order_terminal --argument-names exec_id expected_status max_attempts sleep_sec
    for i in (seq 1 $max_attempts)
        set -l payload (printf '{"executionId":"%s"}' "$exec_id")
        set -l detail (bunx convex run orderWorkflow:getOrderExecution "$payload")
        set -l exec_status (printf '%s\n' "$detail" | jq -r '.execution.status // "missing"')
        echo "  order poll attempt=$i status=$exec_status" 1>&2

        if contains -- $exec_status completed failed interrupted
            if test "$exec_status" != "$expected_status"
                printf '%s\n' "$detail" | jq
                fail "order execution $exec_id ended '$exec_status' (expected '$expected_status')"
            end
            echo "$detail"
            return 0
        end

        sleep $sleep_sec
    end

    fail "order execution $exec_id did not reach terminal status"
end

function poll_scenario_terminal --argument-names exec_id expected_status max_attempts sleep_sec
    for i in (seq 1 $max_attempts)
        set -l payload (printf '{"executionId":"%s"}' "$exec_id")
        set -l detail (bunx convex run scenarioWorkflow:getScenarioExecution "$payload")
        set -l exec_status (printf '%s\n' "$detail" | jq -r '.execution.status // "missing"')
        echo "  scenario poll attempt=$i status=$exec_status" 1>&2

        if contains -- $exec_status completed failed interrupted
            if test "$exec_status" != "$expected_status"
                printf '%s\n' "$detail" | jq
                fail "scenario execution $exec_id ended '$exec_status' (expected '$expected_status')"
            end
            echo "$detail"
            return 0
        end

        sleep $sleep_sec
    end

    fail "scenario execution $exec_id did not reach terminal status"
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
# 1) Concurrent idempotency storm
# -----------------------------------------------------------------------------
set -l STORM_ORDER_ID "ord_storm_"(date +%s)
set -l STORM_PAYLOAD (printf '{"orderId":"%s"}' "$STORM_ORDER_ID")
set -l STORM_CONCURRENCY 12
set -l TMPDIR (mktemp -d)

echo "==> Idempotency storm: orderId=$STORM_ORDER_ID concurrency=$STORM_CONCURRENCY"
for i in (seq 1 $STORM_CONCURRENCY)
    begin
        set -l out (bunx convex run orderWorkflow:startOrder "$STORM_PAYLOAD" | string trim -c '"')
        echo $out > "$TMPDIR/$i.txt"
    end &
end
wait

set -l ALL_IDS
for f in $TMPDIR/*.txt
    set -a ALL_IDS (string trim (cat $f))
end

test (count $ALL_IDS) -eq $STORM_CONCURRENCY; or fail "Missing results from idempotency storm"
set -l UNIQUE_IDS (printf '%s\n' $ALL_IDS | sort -u)
set -l UNIQUE_COUNT (printf '%s\n' $UNIQUE_IDS | wc -l | string trim)

test "$UNIQUE_COUNT" = "1"; or begin
    echo "Returned IDs:" 1>&2
    printf '%s\n' $ALL_IDS 1>&2
    fail "Idempotency storm produced $UNIQUE_COUNT unique executionIds"
end

set -l STORM_EXEC_ID (printf '%s\n' $UNIQUE_IDS | head -n 1 | string trim)
echo "==> Idempotency storm OK executionId=$STORM_EXEC_ID"

set -l STORM_DETAIL (poll_order_terminal "$STORM_EXEC_ID" "completed" 40 1)
assert_jq "$STORM_DETAIL" '.execution.resultKind == "success"' "Storm execution should complete successfully"

# -----------------------------------------------------------------------------
# 2) Interrupt while suspended
# -----------------------------------------------------------------------------
set -l SUSPEND_ID "interrupt_suspend_"(date +%s)
set -l SUSPEND_PAYLOAD (printf '{"id":"%s"}' "$SUSPEND_ID")

echo "==> Start sleep scenario for interrupt-while-suspended: id=$SUSPEND_ID"
set -l SUSPEND_EXEC_ID (bunx convex run scenarioWorkflow:startSleepThenSuccess "$SUSPEND_PAYLOAD" | string trim -c '"')
test -n "$SUSPEND_EXEC_ID"; or fail "startSleepThenSuccess returned empty executionId"

echo "==> Wait for suspended status: executionId=$SUSPEND_EXEC_ID"
set -l SAW_SUSPENDED 0
for i in (seq 1 30)
    set -l payload (printf '{"executionId":"%s"}' "$SUSPEND_EXEC_ID")
    set -l detail (bunx convex run scenarioWorkflow:getScenarioExecution "$payload")
    set -l exec_status (printf '%s\n' "$detail" | jq -r '.execution.status // "missing"')
    echo "  suspend poll attempt=$i status=$exec_status"

    if test "$exec_status" = "suspended"
        set SAW_SUSPENDED 1
        break
    end

    if contains -- $exec_status completed failed interrupted
        printf '%s\n' "$detail" | jq
        fail "Execution reached terminal state before suspension"
    end

    sleep 1
end

test $SAW_SUSPENDED -eq 1; or fail "Did not observe suspended state for sleep scenario"

set -l INTERRUPT_PAYLOAD (printf '{"executionId":"%s","reason":"chaos-interrupt"}' "$SUSPEND_EXEC_ID")
bunx convex run scenarioWorkflow:interruptScenarioExecution "$INTERRUPT_PAYLOAD" >/dev/null

echo "==> Poll interrupted terminal status"
set -l INTERRUPTED_DETAIL (poll_scenario_terminal "$SUSPEND_EXEC_ID" "interrupted" 30 1)
assert_jq "$INTERRUPTED_DETAIL" '.execution.status == "interrupted"' "Expected interrupted status"

# -----------------------------------------------------------------------------
# 3) Retry exhaustion
# -----------------------------------------------------------------------------
set -l EXHAUST_ID "retry_exhaust_"(date +%s)
set -l EXHAUST_PAYLOAD (printf '{"id":"%s"}' "$EXHAUST_ID")

echo "==> Start retry-exhaustion scenario: id=$EXHAUST_ID"
set -l EXHAUST_EXEC_ID (bunx convex run scenarioWorkflow:startRetryExhausted "$EXHAUST_PAYLOAD" | string trim -c '"')
test -n "$EXHAUST_EXEC_ID"; or fail "startRetryExhausted returned empty executionId"

set -l EXHAUST_DETAIL (poll_scenario_terminal "$EXHAUST_EXEC_ID" "failed" 40 1)
assert_jq "$EXHAUST_DETAIL" '.execution.resultKind == "failure"' "Retry-exhaustion should end as failure"
assert_jq "$EXHAUST_DETAIL" '.execution.error | test("forced failure"; "i")' "Retry-exhaustion error should mention forced failure"
assert_jq "$EXHAUST_DETAIL" '(.steps | length) >= 1' "Retry-exhaustion should produce at least one step"

# -----------------------------------------------------------------------------
# 4) Resume-after-terminal is a no-op
# -----------------------------------------------------------------------------
echo "==> Resume-after-terminal checks"

# completed (from storm)
set -l RESUME_COMPLETED_PAYLOAD (printf '{"executionId":"%s"}' "$STORM_EXEC_ID")
bunx convex run scenarioWorkflow:resumeScenarioExecution "$RESUME_COMPLETED_PAYLOAD" >/dev/null
set -l AFTER_COMPLETED (bunx convex run orderWorkflow:getOrderExecution "$RESUME_COMPLETED_PAYLOAD")
assert_jq "$AFTER_COMPLETED" '.execution.status == "completed"' "Completed execution changed after resume"

# interrupted (from suspend+interrupt)
set -l RESUME_INTERRUPTED_PAYLOAD (printf '{"executionId":"%s"}' "$SUSPEND_EXEC_ID")
bunx convex run scenarioWorkflow:resumeScenarioExecution "$RESUME_INTERRUPTED_PAYLOAD" >/dev/null
set -l AFTER_INTERRUPTED (bunx convex run scenarioWorkflow:getScenarioExecution "$RESUME_INTERRUPTED_PAYLOAD")
assert_jq "$AFTER_INTERRUPTED" '.execution.status == "interrupted"' "Interrupted execution changed after resume"

# failed (from retry exhaustion)
set -l RESUME_FAILED_PAYLOAD (printf '{"executionId":"%s"}' "$EXHAUST_EXEC_ID")
bunx convex run scenarioWorkflow:resumeScenarioExecution "$RESUME_FAILED_PAYLOAD" >/dev/null
set -l AFTER_FAILED (bunx convex run scenarioWorkflow:getScenarioExecution "$RESUME_FAILED_PAYLOAD")
assert_jq "$AFTER_FAILED" '.execution.status == "failed"' "Failed execution changed after resume"

echo "✅ Live chaos suite passed"
echo "   stormExecId=$STORM_EXEC_ID"
echo "   interruptedExecId=$SUSPEND_EXEC_ID"
echo "   retryExhaustExecId=$EXHAUST_EXEC_ID"
