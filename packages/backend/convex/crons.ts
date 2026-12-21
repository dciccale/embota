import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval(
  "prune expired invitations",
  { hours: 1 },
  internal.invitations.prune,
  {},
);
crons.interval(
  "resume unfinished deletions",
  { minutes: 10 },
  internal.assets.resume,
  {},
);
export default crons;
