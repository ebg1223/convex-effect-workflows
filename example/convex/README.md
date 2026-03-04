# Example host app for `convexfectflows`

This folder is a minimal Convex app that mounts the standalone component.

For local repo testing, `convex.config.ts` imports `../../src/component/convex.config.js`
instead of a published package name.

## What it demonstrates

- Mounting the component in `convex.config.ts`
- Defining `@effect/workflow` workflow + activities in app code
- Registering activities
- Creating an app-local `activityWorker`
- Defining a one-tick workflow runner
- Starting and querying workflow executions

## Run locally

From repo root:

```bash
npm run build
cd example/convex
npx convex dev
```

Then in another shell:

```bash
npx convex run orderWorkflow:startOrder '{"orderId":"ord_123"}'
```

You can inspect state via:

```bash
npx convex run orderWorkflow:getOrderExecution '{"executionId":"<id>"}'
npx convex run orderWorkflow:listOrderExecutions '{}'
```

## Live validation checklist (recommended)

Because `convex-test` cannot reliably execute nested `workpool/lib` in this
repo layout, run host-app validation manually against a real deployment.

### 1) One-time setup

From repo root:

```bash
npm install
npm run build
```

In the host app folder, configure a deployment (first run is interactive):

```bash
cd example/convex
npx convex dev
```

Keep this process running.

### 2) Start + observe one workflow execution

In a second shell:

```bash
cd example/convex
ORDER_ID="ord_$(date +%s)"
EXEC_ID=$(npx convex run orderWorkflow:startOrder "{\"orderId\":\"$ORDER_ID\"}" | tr -d '"')
echo "executionId=$EXEC_ID"
```

Poll for terminal status:

```bash
cd example/convex
for i in {1..20}; do
  DETAIL=$(npx convex run orderWorkflow:getOrderExecution "{\"executionId\":\"$EXEC_ID\"}")
  STATUS=$(echo "$DETAIL" | jq -r '.execution.status')
  echo "attempt=$i status=$STATUS"
  if [ "$STATUS" = "completed" ] || [ "$STATUS" = "failed" ] || [ "$STATUS" = "interrupted" ]; then
    echo "$DETAIL" | jq
    break
  fi
  sleep 1
done
```

Expected success checks:

- `.execution.status == "completed"`
- `.execution.resultKind == "success"`
- `.execution.resultPreview.status == "processed:<orderId>"`
- `.steps` contains completed activity steps
- `.spans` is non-empty

### 3) Idempotency check

```bash
cd example/convex
FIRST=$(npx convex run orderWorkflow:startOrder '{"orderId":"ord_same"}' | tr -d '"')
SECOND=$(npx convex run orderWorkflow:startOrder '{"orderId":"ord_same"}' | tr -d '"')
printf "first=%s\nsecond=%s\n" "$FIRST" "$SECOND"
```

Expected: `FIRST == SECOND`.

### 4) List query sanity

```bash
cd example/convex
npx convex run orderWorkflow:listOrderExecutions '{"limit":10}' | jq
```

Expected: page entries include `workflowName: "processOrder"` and your recent `executionId`.

### 5) Replace temporary component codegen stubs when deployment is configured

From repo root:

```bash
npx convex codegen --component-dir ./src/component
npm run build
npm run typecheck
npm test
```

