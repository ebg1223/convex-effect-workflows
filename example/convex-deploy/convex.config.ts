import { defineApp } from "convex/server";
import effectWorkflows from "../../src/component/convex.config.js";

const app = defineApp();
app.use(effectWorkflows);

export default app;
