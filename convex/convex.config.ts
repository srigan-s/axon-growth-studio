import workflow from "@convex-dev/workflow/convex.config.js";
import workpool from "@convex-dev/workpool/convex.config.js";
import { defineApp } from "convex/server";

const app = defineApp();
app.use(workflow);
/** The line of organizations whose papers are waiting to be read for a demo. */
app.use(workpool, { name: "readers" });

export default app;
