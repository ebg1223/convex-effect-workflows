# Example host app for `convex-effect-workflows`

This folder contains the full host-app example (including test helpers).

For **real Convex deploy/dev pushes**, use `example/convex-deploy/` (configured in
repo-root `convex.json`) because Convex can't analyze Vite-only test helpers like
`import.meta.glob` in `setup.ts`.

## What it demonstrates

- Mounting the component in `convex.config.ts`
- Defining `@effect/workflow` workflow + activities in app code
- Registering activities
- Creating an app-local `activityWorker`
- Defining a one-tick workflow runner
- Starting and querying workflow executions

## Run against a real deployment

From repo root:

```bash
bun install
bun run build
bunx convex dev --configure existing --typecheck-components
```

Choose your project/deployment in the prompt and let it sync.

Then (still from repo root):

```bash
bunx convex run orderWorkflow:startOrder '{"orderId":"ord_123"}'
bunx convex run orderWorkflow:getOrderExecution '{"executionId":"<id>"}'
bunx convex run orderWorkflow:listOrderExecutions '{"limit":10}'
```

Deploy to prod:

```bash
bunx convex deploy --typecheck-components -y
```

## Live validation checklist (recommended)

```bash
ORDER_ID="ord_$(date +%s)"
EXEC_ID=$(bunx convex run orderWorkflow:startOrder "{\"orderId\":\"$ORDER_ID\"}" | tr -d '"')
echo "executionId=$EXEC_ID"
```

Poll for terminal status:

```bash
for i in {1..20}; do
  DETAIL=$(bunx convex run orderWorkflow:getOrderExecution "{\"executionId\":\"$EXEC_ID\"}")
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
