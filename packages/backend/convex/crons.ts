import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval(
  "prune expired invitations",
  { hours: 1 },
  internal.invitations.prune,
  {},
);
export default crons;
