"use node";
import { charters, direct } from "@embota/worlds/front-desk";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";

// Not open to the studio yet. It starts with the first science order form.
export const route = internalAction({
  args: { request: v.string() },
  handler: async (_ctx, { request }) =>
    direct(request.trim().slice(0, 4000), charters),
});
