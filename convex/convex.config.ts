import workflow from "@convex-dev/workflow/convex.config.js";
import { defineApp } from "convex/server";

const app = defineApp();
app.use(workflow);
// Dedicated instance (own workpool) so provider concurrency is bounded at two across ALL workspaces (D38).
app.use(workflow, { name: "leadershipWorkflow" });

export default app;
