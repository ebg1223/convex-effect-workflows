# Deploy-safe Convex host app

This directory is a deploy-safe copy of `example/convex` that excludes test-only
modules (like `setup.ts` with `import.meta.glob`) so `convex dev` / `convex deploy`
can analyze and push functions successfully.

Use from repo root with `convex.json` pointing to this directory.
