# Deploy-safe Convex host app

This directory is a deploy-safe copy of `example/convex` that excludes test-only
modules (like `setup.ts` with `import.meta.glob`) so `convex dev` / `convex deploy`
can analyze and push functions successfully.

Use from repo root with `convex.json` pointing to this directory.

## Included live scenarios

In addition to `orderWorkflow`, this directory includes `scenarioWorkflow` with
stress-oriented flows:

- `startRetryThenSuccess` → activity fails first attempt, then succeeds via retry
- `startRetryExhausted` → activity fails even after retries (retry exhaustion)
- `startForcedFailure` → deterministic immediate failure path
- `startSleepThenSuccess` → delayed activity path (sleep), then completion
- `createPayloadBoundaryExecutions` → server-side large payload generation + compact payload-boundary metadata for edge-case assertions

### Manual commands

```bash
# Retry scenario (expected completed)
bunx convex run scenarioWorkflow:startRetryThenSuccess '{"id":"retry_manual_1"}'

# Retry-exhaustion scenario (expected failed)
bunx convex run scenarioWorkflow:startRetryExhausted '{"id":"retry_exhaust_manual_1"}'

# Forced failure scenario (expected failed)
bunx convex run scenarioWorkflow:startForcedFailure '{"id":"fail_manual_1"}'

# Sleep scenario (expected completed after delay)
bunx convex run scenarioWorkflow:startSleepThenSuccess '{"id":"sleep_manual_1"}'

# Inspect one execution
bunx convex run scenarioWorkflow:getScenarioExecution '{"executionId":"<id>"}'
```

### Automated live smoke

From repo root:

```bash
./scripts/smoke-scenarios-convex.fish
```
