import { defineApp } from "convex/server";
import effectWorkflows from "@convex-dev/effect-workflows/convex.config";

const app = defineApp();
app.use(effectWorkflows);

export default app;
