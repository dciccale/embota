import credits from "@clipin/convex-credits/convex.config.js";
import teams from "@clipin/convex-teams/convex.config.js";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import stripe from "@convex-dev/stripe/convex.config.js";
import workflow from "@convex-dev/workflow/convex.config.js";
import { defineApp } from "convex/server";

const app = defineApp();
app.use(teams);
app.use(credits);
app.use(stripe);
app.use(workflow);
app.use(rateLimiter);
export default app;
