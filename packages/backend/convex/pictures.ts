import { vEventId, vWorkflowId } from "@convex-dev/workflow";
import { type Infer, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { savedOperation, workflow } from "./jobs";
import { pictureTask, tier, workflowScope } from "./schema";

// The image service has no fixed quota. It refuses requests when its shared
// capacity is full. All books wait in one line, and a refusal pauses the line.
const slots = 2;
const pause = { first: 10_000, longest: 60_000 };
// How long the service can refuse every request before a picture fails.
const patience = 60 * 60_000;
const attempts = 4;
// Convex stops an action after ten minutes. Then its place is free again.
const lease = 11 * 60_000;

type Tier = Infer<typeof tier>;
type Picture = Doc<"pictures">;
const ticket = {
  ...workflowScope,
  // The book's workflow. The picture has its own nested workflow.
  workflowId: vWorkflowId,
  operation: v.string(),
  task: pictureTask,
};
export const attempt = {
  pictureId: v.id("pictures"),
  tier,
  startedAt: v.number(),
};
export const outcome = v.union(
  v.object({ kind: v.literal("drawn") }),
  v.object({ kind: v.literal("busy") }),
  v.object({ kind: v.literal("failed"), error: v.string() }),
);

function lineTier(task: Infer<typeof pictureTask>): Tier {
  switch (task.kind) {
    case "sheet":
      return task.round === 0 ? "draft" : "final";
    case "page":
      return task.tier;
    case "cover":
    case "science":
      return "final";
  }
}
async function lineFor(ctx: MutationCtx, tier: Tier) {
  const line = await ctx.db
    .query("pictureLines")
    .withIndex("by_tier", (q) => q.eq("tier", tier))
    .unique();
  if (line) return line;
  const id = await ctx.db.insert("pictureLines", {
    tier,
    refusals: 0,
    refusedSince: 0,
    pausedUntil: 0,
  });
  const created = await ctx.db.get("pictureLines", id);
  if (!created) throw Error("Missing picture line");
  return created;
}
async function begin(ctx: MutationCtx, picture: Picture, delay = 0) {
  const startedAt = Date.now() + delay;
  await ctx.db.patch("pictures", picture._id, { startedAt });
  const a = { pictureId: picture._id, tier: picture.tier, startedAt };
  const painter =
    picture.task.kind === "science"
      ? internal.science.render.paint
      : internal.render.paint;
  await ctx.scheduler.runAfter(delay, painter, a);
  // Convex runs an action at most once, so an interrupted one never reports back.
  await ctx.scheduler.runAfter(delay + lease, internal.pictures.settle, {
    ...a,
    outcome: { kind: "failed", error: "The picture took too long." },
  });
}
// Start the oldest waiting pictures. After a refusal, try one at a time.
async function dispatch(ctx: MutationCtx, tier: Tier) {
  const line = await lineFor(ctx, tier);
  // The refusal that set the pause also scheduled the next start.
  if (line.pausedUntil > Date.now()) return;
  const drawing = await ctx.db
    .query("pictures")
    .withIndex("by_tier_startedAt", (q) =>
      q.eq("tier", tier).gt("startedAt", 0),
    )
    .take(slots);
  const free = (line.refusals ? 1 : slots) - drawing.length;
  if (free <= 0) return;
  const waiting = await ctx.db
    .query("pictures")
    .withIndex("by_tier_startedAt", (q) =>
      q.eq("tier", tier).eq("startedAt", undefined),
    )
    .take(free);
  for (const picture of waiting) await begin(ctx, picture);
}
async function fail(ctx: MutationCtx, picture: Picture, error: string) {
  await ctx.db.delete("pictures", picture._id);
  await workflow.sendEvent(ctx, { id: picture.eventId, error });
}

// A nested workflow keeps the task in the book's step, so a retry starts from it.
export const draw = workflow
  .define({ args: ticket })
  .handler(async (step, a): Promise<void> => {
    const eventId = await step.runMutation(
      internal.pictures.join,
      { ...a, waiter: step.workflowId },
      { inline: true },
    );
    if (eventId) await step.awaitEvent({ id: eventId });
  });
export const join = internalMutation({
  args: { ...ticket, waiter: vWorkflowId },
  returns: v.union(v.null(), vEventId()),
  handler: async (ctx, { waiter, ...a }) => {
    if (await savedOperation(ctx, a)) return null;
    const eventId = await workflow.createEvent(ctx, {
      name: "picture",
      workflowId: waiter,
    });
    const tier = lineTier(a.task);
    await ctx.db.insert("pictures", {
      ...a,
      tier,
      eventId,
      failures: 0,
      refused: false,
    });
    await dispatch(ctx, tier);
    return eventId;
  },
});
export const current = internalQuery({
  args: attempt,
  handler: async (ctx, a) => {
    const picture = await ctx.db.get("pictures", a.pictureId);
    if (picture?.startedAt !== a.startedAt) return null;
    const { bookId, workspaceId, actorId, workflowId, operation, task } =
      picture;
    return { bookId, workspaceId, actorId, workflowId, operation, task };
  },
});
export const resume = internalMutation({
  args: { tier },
  handler: (ctx, a) => dispatch(ctx, a.tier),
});
export const settle = internalMutation({
  args: { ...attempt, outcome },
  handler: async (ctx, { pictureId, tier, startedAt, outcome }) => {
    const picture = await ctx.db.get("pictures", pictureId);
    // A late report must not touch a newer attempt. A deleted book leaves its place.
    if (picture?.startedAt === startedAt)
      switch (outcome.kind) {
        case "drawn": {
          const line = await lineFor(ctx, tier);
          if (line.refusals)
            await ctx.db.patch("pictureLines", line._id, {
              refusals: 0,
              pausedUntil: 0,
            });
          await ctx.db.delete("pictures", pictureId);
          await workflow.sendEvent(ctx, { id: picture.eventId });
          break;
        }
        case "busy":
          await wait(ctx, picture);
          break;
        case "failed": {
          const failures = picture.failures + 1;
          if (failures >= attempts) await fail(ctx, picture, outcome.error);
          else {
            await ctx.db.patch("pictures", pictureId, { failures });
            // Wait about 5, 20 and 80 seconds.
            await begin(ctx, picture, 5000 * 4 ** (failures - 1));
          }
        }
      }
    await dispatch(ctx, tier);
  },
});
// Put the picture back in its place and pause the line for every book.
async function wait(ctx: MutationCtx, picture: Picture) {
  const line = await lineFor(ctx, picture.tier);
  const now = Date.now();
  const refusedSince = line.refusals ? line.refusedSince : now;
  // Two pictures that were refused together count once.
  if (line.pausedUntil <= now) {
    const delay = Math.min(pause.longest, pause.first * 2 ** line.refusals);
    const pausedUntil = now + delay;
    await ctx.db.patch("pictureLines", line._id, {
      refusals: line.refusals + 1,
      refusedSince,
      pausedUntil,
    });
    await ctx.scheduler.runAt(pausedUntil, internal.pictures.resume, {
      tier: picture.tier,
    });
    console.warn(
      `Image service busy (${picture.tier}). Next try in ${delay / 1000} s.`,
    );
  }
  if (now - Math.max(refusedSince, picture._creationTime) >= patience) {
    console.error("The image service refused every picture for an hour.", {
      bookId: picture.bookId,
    });
    return fail(ctx, picture, "The image service is busy.");
  }
  await ctx.db.patch("pictures", picture._id, {
    startedAt: undefined,
    refused: true,
  });
}
