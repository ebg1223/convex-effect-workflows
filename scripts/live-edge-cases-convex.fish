#!/usr/bin/env fish

# Live edge-case deployment suite for Convex Effect workflows.
#
# Usage:
#   ./scripts/live-edge-cases-convex.fish
#   ./scripts/live-edge-cases-convex.fish --skip-push
#
# Runs 12 deployment tests:
# T1  Double interrupt idempotency
# T2  Runner stale-generation guard
# T3  Zero/negative deferred wake delays
# T4  Payload boundary under/over inline threshold
# T5  Duplicate completion with different payloads
# T6  Burst of distinct workflow starts in parallel
# T7  Orphaned span + stale completion warning log
# T8  Desc log cursor pagination with dense timestamps
# T9  Stale generation completeExecution rejection
# T10 Desc execution cursor pagination with same startedAt
# T11 Concurrent interrupt + resume race
# T12 setRunning/setSuspended terminal guards

function hard_fail
    echo "❌ $argv" 1>&2
    exit 1
end

function assert_jq --argument-names json expr
    printf '%s\n' "$json" | jq -e "$expr" >/dev/null
end

function run_convex --argument-names scope func payload
    set -l max_attempts 6

    for attempt in (seq 1 $max_attempts)
        set -l out ""
        if test "$scope" = "component"
            set out (bunx convex run --component effectWorkflows $func "$payload" 2>&1)
        else
            set out (bunx convex run $func "$payload" 2>&1)
        end
        set -l rc $status

        if test $rc -eq 0
            echo "$out"
            return 0
        end

        set -l transient 0
        if string match -rq 'WorkerOverloaded|InternalServerError|Try again later|timed out' -- "$out"
            set transient 1
        end

        echo "$out" 1>&2

        if test $transient -eq 1; and test $attempt -lt $max_attempts
            sleep (math "min(8, $attempt)")
            continue
        end

        return $rc
    end

    return 1
end

function run_component --argument-names func payload
    run_convex component $func "$payload"
end

function run_public --argument-names func payload
    run_convex public $func "$payload"
end

function poll_public_terminal --argument-names get_func execution_id max_attempts sleep_sec
    for i in (seq 1 $max_attempts)
        set -l payload (printf '{"executionId":"%s"}' "$execution_id")
        set -l detail (run_public $get_func "$payload")
        if test $status -ne 0
            return 1
        end
        set -l exec_status (printf '%s\n' "$detail" | jq -r '.execution.status // "missing"')
        echo "  poll attempt=$i status=$exec_status" 1>&2
        if contains -- $exec_status completed failed interrupted
            echo "$detail"
            return 0
        end
        sleep $sleep_sec
    end
    return 1
end

function wait_public_status --argument-names get_func execution_id expected_status max_attempts sleep_sec
    for i in (seq 1 $max_attempts)
        set -l payload (printf '{"executionId":"%s"}' "$execution_id")
        set -l detail (run_public $get_func "$payload")
        if test $status -ne 0
            return 1
        end
        set -l exec_status (printf '%s\n' "$detail" | jq -r '.execution.status // "missing"')
        echo "  wait attempt=$i status=$exec_status" 1>&2
        if test "$exec_status" = "$expected_status"
            echo "$detail"
            return 0
        end
        if contains -- $exec_status completed failed interrupted
            # Reached different terminal state before expected status.
            return 2
        end
        sleep $sleep_sec
    end
    return 1
end

function poll_deferred_value --argument-names execution_id deferred_name max_attempts sleep_sec
    for i in (seq 1 $max_attempts)
        set -l payload (printf '{"executionId":"%s","deferredName":"%s"}' "$execution_id" "$deferred_name")
        set -l value (run_component deferreds:deferredResult "$payload")
        if test $status -ne 0
            return 1
        end

        if test "$value" != "null"
            echo "$value"
            return 0
        end

        sleep $sleep_sec
    end

    return 1
end

function pass_case --argument-names name
    echo "✅ $name"
    set -g PASSED_COUNT (math $PASSED_COUNT + 1)
end

function fail_case --argument-names name message detail
    echo "❌ $name - $message"
    if test -n "$detail"
        if printf '%s\n' "$detail" | jq . >/dev/null 2>/dev/null
            printf '%s\n' "$detail" | jq .
        else
            echo "$detail"
        end
    end
    set -g FAILED_COUNT (math $FAILED_COUNT + 1)
    set -ga FAILED_CASES "$name :: $message"
end

if not type -q jq
    hard_fail "jq is required. Install jq and rerun."
end

set -l SKIP_PUSH 0
if test (count $argv) -gt 0
    if test "$argv[1]" = "--skip-push"
        set SKIP_PUSH 1
    else
        hard_fail "Unknown arg: $argv[1] (supported: --skip-push)"
    end
end

set -l script_path (status --current-filename)
set -l script_dir (cd (dirname $script_path); pwd)
set -l repo_root (cd "$script_dir/.."; pwd)
cd "$repo_root"; or hard_fail "Unable to cd to repo root: $repo_root"

set -g PASSED_COUNT 0
set -g FAILED_COUNT 0
set -g FAILED_CASES

echo "==> Repo root: $repo_root"
if test $SKIP_PUSH -eq 0
    echo "==> Build + push latest code"
    bun run build; or hard_fail "Build failed"
    bunx convex dev --once --typecheck-components; or hard_fail "Convex push failed"
else
    echo "==> Skipping build/push (--skip-push)"
end

# -----------------------------------------------------------------------------
# T1: Double interrupt idempotency + stale completion rejection
# -----------------------------------------------------------------------------
set -l T "T1 double interrupt + stale completion"
set -l exec_id "edge_t1_"(date +%s)
set -l work_id "t1-work-"(date +%s)
set -l detail ""

set -l c1 (run_component executions:createExecution (printf '{"workflowName":"edgeT1","executionId":"%s","payload":{}}' "$exec_id"))
if test $status -ne 0
    fail_case "$T" "createExecution failed" "$c1"
else
    run_component journalSteps:appendJournalStep (printf '{"executionId":"%s","stepNumber":0,"kind":"activity","name":"t1Activity","signature":{"kind":"activity","opName":"t1Activity"},"input":null}' "$exec_id") >/dev/null
    set -l s1 $status
    run_component journalSteps:suspendJournalStep (printf '{"executionId":"%s","stepNumber":0,"workId":"%s"}' "$exec_id" "$work_id") >/dev/null
    set -l s2 $status
    set -l i1 (run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"t1-first"}' "$exec_id"))
    set -l si1 $status
    set -l i2 (run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"t1-second"}' "$exec_id"))
    set -l si2 $status
    set -l stale (run_component onComplete:handleActivityCompletion (printf '{"workId":"%s","context":{"executionId":"%s","stepNumber":0,"generation":0},"result":{"kind":"success","returnValue":{"v":"late"}}}' "$work_id" "$exec_id"))
    set -l ss $status
    set -l step (run_component journalSteps:getJournalStep (printf '{"executionId":"%s","stepNumber":0}' "$exec_id"))
    set -l ex (run_component executions:getExecution (printf '{"executionId":"%s"}' "$exec_id"))

    set -l t1_ok 1
    set -l t1_errors

    if test $s1 -ne 0
        set t1_ok 0
        set -a t1_errors "appendJournalStep failed"
    end
    if test $s2 -ne 0
        set t1_ok 0
        set -a t1_errors "suspendJournalStep failed"
    end
    if test $si1 -ne 0
        set t1_ok 0
        set -a t1_errors "first interrupt failed"
    end
    if test $si2 -ne 0
        set t1_ok 0
        set -a t1_errors "second interrupt failed"
    end
    if test $ss -ne 0
        set t1_ok 0
        set -a t1_errors "stale completion call failed"
    end
    if not assert_jq "$i1" '.generation == 1'
        set t1_ok 0
        set -a t1_errors "first interrupt generation != 1"
    end
    if not assert_jq "$i2" '.generation == 1'
        set t1_ok 0
        set -a t1_errors "second interrupt should be terminal no-op (generation == 1)"
    end
    if not assert_jq "$stale" '.processed == true and .stale == true and .resumed == false'
        set t1_ok 0
        set -a t1_errors "stale completion contract mismatch"
    end
    if not assert_jq "$step" '.state == "suspended"'
        set t1_ok 0
        set -a t1_errors "step not left suspended"
    end
    if not assert_jq "$ex" '.status == "interrupted" and .generation == 1 and .error == "t1-first"'
        set t1_ok 0
        set -a t1_errors "execution should remain interrupted with generation=1 and original error"
    end

    if test $t1_ok -eq 1
        pass_case "$T"
    else
        fail_case "$T" (string join '; ' $t1_errors) (printf '{"i1":%s,"i2":%s,"stale":%s,"step":%s,"execution":%s}' "$i1" "$i2" "$stale" "$step" "$ex")
    end
end

# -----------------------------------------------------------------------------
# T2: Runner stale generation guard and terminal guard
# -----------------------------------------------------------------------------
set -l T "T2 runner generation guards"
set -l exec_id "edge_t2_"(date +%s)

set -l created (run_component executions:createExecution (printf '{"workflowName":"edgeT2","executionId":"%s","payload":{}}' "$exec_id"))
if test $status -ne 0
    fail_case "$T" "createExecution failed" "$created"
else
    set -l int (run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"t2"}' "$exec_id"))
    set -l stale_run (run_component runner:run (printf '{"executionId":"%s","generation":0}' "$exec_id"))
    set -l term_run (run_component runner:run (printf '{"executionId":"%s","generation":1}' "$exec_id"))

    if assert_jq "$stale_run" '.enqueued == false and .reason == "stale_generation"'; and assert_jq "$term_run" '.enqueued == false and .reason == "terminal_execution"'
        pass_case "$T"
    else
        fail_case "$T" "runner reason mismatch" "$term_run"
    end
end

# -----------------------------------------------------------------------------
# T3: Zero-delay and negative-delay deferred wake
# -----------------------------------------------------------------------------
set -l T "T3 deferred wake delay clamp"
set -l exec_id "edge_t3_"(date +%s)

set -l created (run_component executions:createExecution (printf '{"workflowName":"edgeT3","executionId":"%s","payload":{}}' "$exec_id"))
if test $status -ne 0
    fail_case "$T" "createExecution failed" "$created"
else
    run_component deferreds:registerDeferred (printf '{"executionId":"%s","deferredName":"zero"}' "$exec_id") >/dev/null
    run_component clocks:scheduleDeferredWake (printf '{"executionId":"%s","deferredName":"zero","delayMs":0,"exit":{"kind":"zero"}}' "$exec_id") >/dev/null
    set -l zero_value (poll_deferred_value "$exec_id" "zero" 20 1)
    set -l zero_ok $status

    run_component deferreds:registerDeferred (printf '{"executionId":"%s","deferredName":"negative"}' "$exec_id") >/dev/null
    run_component clocks:scheduleDeferredWake (printf '{"executionId":"%s","deferredName":"negative","delayMs":-5000,"exit":{"kind":"negative"}}' "$exec_id") >/dev/null
    set -l neg_value (poll_deferred_value "$exec_id" "negative" 20 1)
    set -l neg_ok $status

    if test $zero_ok -eq 0; and test $neg_ok -eq 0; and assert_jq "$zero_value" '.kind == "zero"'; and assert_jq "$neg_value" '.kind == "negative"'
        pass_case "$T"
    else
        fail_case "$T" "deferred wake did not resolve as expected" "$neg_value"
    end
end

# -----------------------------------------------------------------------------
# T4: Payload under/over inline threshold (server-side generation)
# -----------------------------------------------------------------------------
set -l T "T4 payload boundary under/over threshold"
set -l base_id "edge_t4_"(date +%s)
set -l boundary_payload (printf '{"baseId":"%s","underSize":200000,"overSize":300000}' "$base_id")
set -l boundary (run_public scenarioWorkflow:createPayloadBoundaryExecutions "$boundary_payload")
if test $status -ne 0
    fail_case "$T" "createPayloadBoundaryExecutions failed" "$boundary"
else
    if assert_jq "$boundary" '.underHasPayloadRef == false and .overHasPayloadRef == true and .overPayloadPreviewTruncated == true'
        pass_case "$T"
    else
        fail_case "$T" "payload offload boundary expectations failed" "$boundary"
    end
end

# -----------------------------------------------------------------------------
# T5: Duplicate completion with different payloads
# -----------------------------------------------------------------------------
set -l T "T5 duplicate completion idempotency"
set -l exec_id "edge_t5_"(date +%s)
set -l work_id "t5-work-"(date +%s)

set -l created (run_component executions:createExecution (printf '{"workflowName":"edgeT5","executionId":"%s","payload":{}}' "$exec_id"))
if test $status -ne 0
    fail_case "$T" "createExecution failed" "$created"
else
    run_component journalSteps:appendJournalStep (printf '{"executionId":"%s","stepNumber":0,"kind":"activity","name":"dupCompletion","signature":{"kind":"activity","opName":"dupCompletion"},"input":null}' "$exec_id") >/dev/null
    run_component journalSteps:suspendJournalStep (printf '{"executionId":"%s","stepNumber":0,"workId":"%s"}' "$exec_id" "$work_id") >/dev/null

    set -l first (run_component onComplete:handleActivityCompletion (printf '{"workId":"%s","context":{"executionId":"%s","stepNumber":0,"generation":0},"result":{"kind":"success","returnValue":{"value":"first"}}}' "$work_id" "$exec_id"))
    set -l second (run_component onComplete:handleActivityCompletion (printf '{"workId":"%s","context":{"executionId":"%s","stepNumber":0,"generation":0},"result":{"kind":"success","returnValue":{"value":"second"}}}' "$work_id" "$exec_id"))
    set -l step (run_component journalSteps:getJournalStep (printf '{"executionId":"%s","stepNumber":0}' "$exec_id"))

    if assert_jq "$first" '.processed == true'; and assert_jq "$second" '.processed == false'; and assert_jq "$step" '.state == "completed" and .runResult.valuePreview.value == "first"'
        pass_case "$T"
    else
        fail_case "$T" "duplicate completion handling incorrect" "$step"
    end
end

# -----------------------------------------------------------------------------
# T6: Rapid burst of distinct workflow starts in parallel
# -----------------------------------------------------------------------------
set -l T "T6 burst starts distinct keys"
set -l tmpdir (mktemp -d)
set -l burst_count 8

for i in (seq 1 $burst_count)
    set -l oid "ord_burst_"(date +%s)"_"$i
    set -l payload (printf '{"orderId":"%s"}' "$oid")
    begin
        set -l out ""
        for attempt in (seq 1 3)
            set out (run_public orderWorkflow:startOrder "$payload" | string trim -c '"')
            if test $status -eq 0; and test -n "$out"
                break
            end
            sleep 1
        end

        if test -z "$out"
            echo "__ERR__" > "$tmpdir/$i.txt"
        else
            echo "$out" > "$tmpdir/$i.txt"
        end
    end &
end
wait

set -l ids
for f in $tmpdir/*.txt
    if test -f "$f"
        set -a ids (string trim (cat "$f"))
    end
end

set -l err_count (printf '%s\n' $ids | rg '^__ERR__$' | wc -l | string trim)
set -l uniq (printf '%s\n' $ids | sed '/^$/d' | rg -v '^__ERR__$' | sort -u)
set -l uniq_count (printf '%s\n' $uniq | sed '/^$/d' | wc -l | string trim)

set -l all_completed 1
set -l burst_statuses
if test "$err_count" = "0"; and test "$uniq_count" = "$burst_count"
    set -l pending $uniq

    for attempt in (seq 1 180)
        if test (count $pending) -eq 0
            break
        end

        set -l next_pending
        for eid in $pending
            set -l payload (printf '{"executionId":"%s"}' "$eid")
            set -l d (run_public orderWorkflow:getOrderExecution "$payload")
            if test $status -ne 0
                # Transient read failure; keep pending.
                set -a next_pending $eid
                continue
            end

            set -l st (printf '%s\n' "$d" | jq -r '.execution.status // "missing"')
            if contains -- $st completed failed interrupted
                set -a burst_statuses "$eid:$st"
                if test "$st" != "completed"
                    set all_completed 0
                end
            else
                set -a next_pending $eid
            end
        end

        set pending $next_pending
        if test (count $pending) -gt 0
            sleep 1
        end
    end

    if test (count $pending) -gt 0
        set all_completed 0
        for eid in $pending
            set -a burst_statuses "$eid:timeout"
        end
    end
else
    set all_completed 0
end

if test $all_completed -eq 1
    pass_case "$T"
else
    set -l ids_csv (string join ',' $ids)
    set -l statuses_csv (string join ',' $burst_statuses)
    set -l detail_raw (printf 'errorStarts=%s uniqueCount=%s ids=[%s] statuses=[%s]' "$err_count" "$uniq_count" "$ids_csv" "$statuses_csv")
    fail_case "$T" "expected $burst_count unique completed executions" "$detail_raw"
end

# -----------------------------------------------------------------------------
# T7: Orphaned span after interrupt + stale completion warning log
# -----------------------------------------------------------------------------
set -l T "T7 orphaned span + stale log"
set -l exec_id "edge_t7_"(date +%s)
set -l work_id "t7-work-"(date +%s)

set -l c (run_component executions:createExecution (printf '{"workflowName":"edgeT7","executionId":"%s","payload":{}}' "$exec_id"))
if test $status -ne 0
    fail_case "$T" "createExecution failed" "$c"
else
    set -l ex (run_component executions:getExecution (printf '{"executionId":"%s"}' "$exec_id"))
    set -l trace_id (printf '%s\n' "$ex" | jq -r '.traceId')
    set -l span (run_component spans:createSpan (printf '{"executionId":"%s","traceId":"%s","name":"orphanSpan","kind":"activity","stepNumber":0}' "$exec_id" "$trace_id"))
    set -l span_id (printf '%s\n' "$span" | jq -r '.spanId')

    run_component journalSteps:appendJournalStep (printf '{"executionId":"%s","stepNumber":0,"kind":"activity","name":"orphanSpan","signature":{"kind":"activity","opName":"orphanSpan"},"spanId":"%s","input":null}' "$exec_id" "$span_id") >/dev/null
    run_component journalSteps:suspendJournalStep (printf '{"executionId":"%s","stepNumber":0,"workId":"%s"}' "$exec_id" "$work_id") >/dev/null
    run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"t7 interrupt"}' "$exec_id") >/dev/null

    set -l stale (run_component onComplete:handleActivityCompletion (printf '{"workId":"%s","context":{"executionId":"%s","stepNumber":0,"spanId":"%s","generation":0},"result":{"kind":"success","returnValue":{"ok":true}}}' "$work_id" "$exec_id" "$span_id"))
    set -l got_span (run_component spans:getExecutionSpan (printf '{"executionId":"%s","spanId":"%s"}' "$exec_id" "$span_id"))
    set -l got_step (run_component journalSteps:getJournalStep (printf '{"executionId":"%s","stepNumber":0}' "$exec_id"))
    set -l logs (run_component dashboard:listExecutionLogs (printf '{"executionId":"%s","source":"engine","limit":20}' "$exec_id"))

    if assert_jq "$stale" '.stale == true'; and assert_jq "$got_span" '.status == "started"'; and assert_jq "$got_step" '.state == "suspended"'; and assert_jq "$logs" 'any(.page[]; .level == "warn" and (.message | test("stale"; "i")))'
        pass_case "$T"
    else
        fail_case "$T" "stale/orphan invariants failed" "$logs"
    end
end

# -----------------------------------------------------------------------------
# T8: Desc-order log pagination with dense timestamps
# -----------------------------------------------------------------------------
set -l T "T8 desc log cursor dense timestamps"
set -l exec_id "edge_t8_"(date +%s)
set -l ts 1700000000000

set -l c (run_component executions:createExecution (printf '{"workflowName":"edgeT8","executionId":"%s","payload":{}}' "$exec_id"))
if test $status -ne 0
    fail_case "$T" "createExecution failed" "$c"
else
    for i in (seq 1 6)
        run_component logs:appendLog (printf '{"executionId":"%s","level":"info","source":"activity","spanId":"dense-span","message":"dense-%s","timestamp":%s}' "$exec_id" "$i" "$ts") >/dev/null
    end

    set -l p1 (run_component dashboard:listExecutionLogs (printf '{"executionId":"%s","source":"activity","order":"desc","limit":2}' "$exec_id"))
    set -l c1_t (printf '%s\n' "$p1" | jq -r '.cursor.timestamp')
    set -l c1_i (printf '%s\n' "$p1" | jq -r '.cursor.logId')
    set -l p2 (run_component dashboard:listExecutionLogs (printf '{"executionId":"%s","source":"activity","order":"desc","limit":2,"afterTimestamp":%s,"afterLogId":"%s"}' "$exec_id" "$c1_t" "$c1_i"))
    set -l c2_t (printf '%s\n' "$p2" | jq -r '.cursor.timestamp')
    set -l c2_i (printf '%s\n' "$p2" | jq -r '.cursor.logId')
    set -l p3 (run_component dashboard:listExecutionLogs (printf '{"executionId":"%s","source":"activity","order":"desc","limit":2,"afterTimestamp":%s,"afterLogId":"%s"}' "$exec_id" "$c2_t" "$c2_i"))

    set -l ids1 (printf '%s\n' "$p1" | jq -r '.page[]._id')
    set -l ids2 (printf '%s\n' "$p2" | jq -r '.page[]._id')
    set -l ids3 (printf '%s\n' "$p3" | jq -r '.page[]._id')
    set -l all_ids $ids1 $ids2 $ids3
    set -l unique_count (printf '%s\n' $all_ids | sed '/^$/d' | sort -u | wc -l | string trim)

    if assert_jq "$p1" '(.page | length) == 2'; and assert_jq "$p2" '(.page | length) == 2'; and assert_jq "$p3" '(.page | length) == 2 and .isDone == true'; and test "$unique_count" = "6"
        pass_case "$T"
    else
        fail_case "$T" "cursor pagination produced duplicates/gaps" (printf '{"p1":%s,"p2":%s,"p3":%s}' "$p1" "$p2" "$p3")
    end
end

# -----------------------------------------------------------------------------
# T9: completeExecution stale-generation and terminal rejection
# -----------------------------------------------------------------------------
set -l T "T9 stale completeExecution rejection"
set -l exec_id "edge_t9_"(date +%s)

set -l c (run_component executions:createExecution (printf '{"workflowName":"edgeT9","executionId":"%s","payload":{}}' "$exec_id"))
if test $status -ne 0
    fail_case "$T" "createExecution failed" "$c"
else
    set -l r (run_component executions:setExecutionRunning (printf '{"executionId":"%s","generation":0}' "$exec_id"))
    set -l i (run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"t9"}' "$exec_id"))
    set -l stale_complete (run_component executions:completeExecution (printf '{"executionId":"%s","generation":0,"kind":"success","result":{"ok":true}}' "$exec_id"))
    set -l term_complete (run_component executions:completeExecution (printf '{"executionId":"%s","generation":1,"kind":"success","result":{"ok":true}}' "$exec_id"))
    set -l ex (run_component executions:getExecution (printf '{"executionId":"%s"}' "$exec_id"))

    if assert_jq "$r" '.changed == true'; and assert_jq "$i" '.generation == 1'; and assert_jq "$stale_complete" '.changed == false'; and assert_jq "$term_complete" '.changed == false'; and assert_jq "$ex" '.status == "interrupted"'
        pass_case "$T"
    else
        fail_case "$T" "completeExecution guard behavior mismatch" "$ex"
    end
end

# -----------------------------------------------------------------------------
# T10: Desc execution cursor with same startedAt
# -----------------------------------------------------------------------------
set -l T "T10 desc execution cursor same startedAt"
set -l wf "edgeT10_"(date +%s)
set -l started_at 1700000001111
set -l created_ids

for i in (seq 1 5)
    set -l eid "edge_t10_"(date +%s)"_"$i
    set -l c (run_component executions:createExecution (printf '{"workflowName":"%s","executionId":"%s","payload":{}}' "$wf" "$eid"))
    if test $status -ne 0
        set created_ids
        break
    end
    run_component executions:internalPatchExecution (printf '{"executionId":"%s","startedAt":%s}' "$eid" "$started_at") >/dev/null
    set -a created_ids $eid
end

if test (count $created_ids) -ne 5
    fail_case "$T" "failed creating patched executions" ""
else
    set -l p1 (run_component dashboard:listExecutions (printf '{"workflowName":"%s","order":"desc","limit":2}' "$wf"))
    set -l c1_started (printf '%s\n' "$p1" | jq -r '.cursor.startedAt')
    set -l c1_exec (printf '%s\n' "$p1" | jq -r '.cursor.executionId')
    set -l p2 (run_component dashboard:listExecutions (printf '{"workflowName":"%s","order":"desc","limit":2,"cursorStartedAt":%s,"cursorExecutionId":"%s"}' "$wf" "$c1_started" "$c1_exec"))
    set -l c2_started (printf '%s\n' "$p2" | jq -r '.cursor.startedAt')
    set -l c2_exec (printf '%s\n' "$p2" | jq -r '.cursor.executionId')
    set -l p3 (run_component dashboard:listExecutions (printf '{"workflowName":"%s","order":"desc","limit":2,"cursorStartedAt":%s,"cursorExecutionId":"%s"}' "$wf" "$c2_started" "$c2_exec"))

    set -l ids1 (printf '%s\n' "$p1" | jq -r '.page[].executionId')
    set -l ids2 (printf '%s\n' "$p2" | jq -r '.page[].executionId')
    set -l ids3 (printf '%s\n' "$p3" | jq -r '.page[].executionId')
    set -l all_ids $ids1 $ids2 $ids3
    set -l unique_count (printf '%s\n' $all_ids | sed '/^$/d' | sort -u | wc -l | string trim)

    if assert_jq "$p1" '(.page | length) == 2'; and assert_jq "$p2" '(.page | length) == 2'; and assert_jq "$p3" '(.page | length) == 1 and .isDone == true'; and test "$unique_count" = "5"
        pass_case "$T"
    else
        fail_case "$T" "desc execution cursor mismatch" (printf '{"p1":%s,"p2":%s,"p3":%s}' "$p1" "$p2" "$p3")
    end
end

# -----------------------------------------------------------------------------
# T11: Concurrent interrupt + resume race
# -----------------------------------------------------------------------------
set -l T "T11 concurrent interrupt + resume race"
set -l sid "edge_t11_"(date +%s)
set -l start (run_public scenarioWorkflow:startSleepThenSuccess (printf '{"id":"%s"}' "$sid"))
if test $status -ne 0
    fail_case "$T" "startSleepThenSuccess failed" "$start"
else
    set -l exec_id (string trim -c '"' "$start")
    set -l suspended_detail (wait_public_status scenarioWorkflow:getScenarioExecution "$exec_id" suspended 30 1)
    set -l ws $status
    if test $ws -ne 0
        fail_case "$T" "did not observe suspended state before race" "$suspended_detail"
    else
        begin
            run_public scenarioWorkflow:interruptScenarioExecution (printf '{"executionId":"%s","reason":"t11 interrupt"}' "$exec_id") >/dev/null
        end &
        begin
            run_public scenarioWorkflow:resumeScenarioExecution (printf '{"executionId":"%s"}' "$exec_id") >/dev/null
        end &
        wait

        set -l final (poll_public_terminal scenarioWorkflow:getScenarioExecution "$exec_id" 40 1)
        if test $status -ne 0
            fail_case "$T" "did not reach terminal state" "$final"
        else
            set -l race_outcome (printf '%s\n' "$final" | jq -r '.execution.status // "missing"')
            if assert_jq "$final" '.execution.status == "completed" or .execution.status == "interrupted"'
                echo "   race outcome=$race_outcome"
                pass_case "$T"
            else
                fail_case "$T" "unexpected terminal status" "$final"
            end
        end
    end
end

# -----------------------------------------------------------------------------
# T12: setRunning/setSuspended terminal guards
# -----------------------------------------------------------------------------
set -l T "T12 execution status transition guards"
set -l a "edge_t12_a_"(date +%s)
set -l b "edge_t12_b_"(date +%s)

set -l ca (run_component executions:createExecution (printf '{"workflowName":"edgeT12","executionId":"%s","payload":{}}' "$a"))
set -l ca_status $status
set -l cb (run_component executions:createExecution (printf '{"workflowName":"edgeT12","executionId":"%s","payload":{}}' "$b"))
set -l cb_status $status

if test $ca_status -ne 0; or test $cb_status -ne 0
    fail_case "$T" "createExecution failed" (printf 'ca_status=%s cb_status=%s ca=%s cb=%s' "$ca_status" "$cb_status" "$ca" "$cb")
else
    set -l ar1 (run_component executions:setExecutionRunning (printf '{"executionId":"%s","generation":0}' "$a"))
    set -l ai (run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"t12"}' "$a"))
    set -l ai_term (run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"t12-second"}' "$a"))
    set -l ar_stale (run_component executions:setExecutionRunning (printf '{"executionId":"%s","generation":0}' "$a"))
    set -l ar_term (run_component executions:setExecutionRunning (printf '{"executionId":"%s","generation":1}' "$a"))
    set -l aex (run_component executions:getExecution (printf '{"executionId":"%s"}' "$a"))

    set -l bs1 (run_component executions:setExecutionSuspended (printf '{"executionId":"%s","generation":0}' "$b"))
    set -l bc (run_component executions:completeExecution (printf '{"executionId":"%s","generation":0,"kind":"success","result":{"ok":true}}' "$b"))
    set -l bi_term (run_component executions:interruptExecution (printf '{"executionId":"%s","reason":"late interrupt"}' "$b"))
    set -l bs_term (run_component executions:setExecutionSuspended (printf '{"executionId":"%s","generation":0}' "$b"))
    set -l bex (run_component executions:getExecution (printf '{"executionId":"%s"}' "$b"))

    set -l t12_ok 1
    set -l t12_errors

    if not assert_jq "$ar1" '.changed == true'
        set t12_ok 0
        set -a t12_errors "setExecutionRunning initial should change"
    end
    if not assert_jq "$ai" '.generation == 1'
        set t12_ok 0
        set -a t12_errors "interrupt should bump generation to 1"
    end
    if not assert_jq "$ai_term" '.generation == 1'
        set t12_ok 0
        set -a t12_errors "interrupt on interrupted execution should be terminal no-op"
    end
    if not assert_jq "$ar_stale" '.changed == false'
        set t12_ok 0
        set -a t12_errors "setExecutionRunning stale generation should be false"
    end
    if not assert_jq "$ar_term" '.changed == false'
        set t12_ok 0
        set -a t12_errors "setExecutionRunning terminal should be false"
    end
    if not assert_jq "$aex" '.status == "interrupted" and .generation == 1 and .error == "t12"'
        set t12_ok 0
        set -a t12_errors "execution A should remain interrupted with original reason"
    end
    if not assert_jq "$bs1" '.changed == true'
        set t12_ok 0
        set -a t12_errors "setExecutionSuspended initial should change"
    end
    if not assert_jq "$bc" '.changed == true'
        set t12_ok 0
        set -a t12_errors "completeExecution should change for execution B"
    end
    if not assert_jq "$bi_term" '.generation == 0'
        set t12_ok 0
        set -a t12_errors "interrupt on completed execution should be terminal no-op"
    end
    if not assert_jq "$bs_term" '.changed == false'
        set t12_ok 0
        set -a t12_errors "setExecutionSuspended terminal should be false"
    end
    if not assert_jq "$bex" '.status == "completed" and .generation == 0 and (.error == null or .error == "")'
        set t12_ok 0
        set -a t12_errors "execution B should remain completed without interrupt mutation"
    end

    if test $t12_ok -eq 1
        pass_case "$T"
    else
        fail_case "$T" (string join '; ' $t12_errors) (printf '{"ar1":%s,"ai":%s,"aiTerm":%s,"arStale":%s,"arTerm":%s,"aExecution":%s,"bs1":%s,"bc":%s,"biTerm":%s,"bsTerm":%s,"bExecution":%s}' "$ar1" "$ai" "$ai_term" "$ar_stale" "$ar_term" "$aex" "$bs1" "$bc" "$bi_term" "$bs_term" "$bex")
    end
end

# -----------------------------------------------------------------------------
# Summary
# -----------------------------------------------------------------------------
echo ""
echo "==> Edge-case suite summary"
echo "Passed: $PASSED_COUNT"
echo "Failed: $FAILED_COUNT"

if test $FAILED_COUNT -gt 0
    echo "Failed cases:"
    for case in $FAILED_CASES
        echo "  - $case"
    end
    exit 1
end

echo "✅ All edge-case deployment tests passed"
