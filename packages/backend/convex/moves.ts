import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { hasActiveCopy } from "./access";
import { bookScope } from "./schema";
import { prefix, storage } from "./storage";
import { requireBook, requireWorkspace } from "./workspaces";

const limiter = new RateLimiter(components.rateLimiter, {
  moveBook: { kind: "token bucket", period: HOUR, rate: 20, capacity: 10 },
});
// Pages that are open during a move use links that work for up to an hour.
const cleanupDelay = 75 * MINUTE;
const libraries = v.array(bookScope.workspaceId);

async function check(
  ctx: QueryCtx,
  bookId: Id<"books">,
  workspaceId: Id<"workspaceAccounts">,
) {
  const { book, actorId, personal } = await requireBook(ctx, bookId);
  const target = await requireWorkspace(ctx, workspaceId);
  if (book.createdBy !== actorId)
    throw new ConvexError("Only the author can move this book.");
  // Everyone in a shared library works on the books that start there.
  if (personal === target.personal || (!personal && !book.authorOnly))
    throw new ConvexError("This book can’t move to that library.");
  if (book.status !== "ready" || book.pendingOrder || book.activeWorkflowId)
    throw new ConvexError("Finish this book before you move it.");
  if (await hasActiveCopy(ctx, bookId))
    throw new ConvexError(
      "Wait a moment for the translation to finish preparing.",
    );
  return { book, target };
}
export const begin = internalMutation({
  args: bookScope,
  handler: async (ctx, { bookId, workspaceId }) => {
    const { book, target } = await check(ctx, bookId, workspaceId);
    await limiter.limit(ctx, "moveBook", {
      key: book.createdBy,
      throws: true,
    });
    const from = book.workspaceId;
    const old = book.leftovers;
    const job = old && (await ctx.db.system.get(old.job));
    // The cleanup must never delete files that this move is copying.
    if (job?.state.kind === "inProgress")
      throw new ConvexError("Wait a minute before you move this book again.");
    if (old && job?.state.kind === "pending")
      await ctx.scheduler.cancel(old.job);
    const workspaceIds = [
      ...new Set([
        ...(old && job && job.state.kind !== "success" ? old.workspaceIds : []),
        from,
        target.workspaceId,
      ]),
    ];
    await ctx.db.patch("books", bookId, {
      leftovers: {
        workspaceIds,
        job: await ctx.scheduler.runAfter(
          cleanupDelay,
          internal.moves.cleanup,
          { bookId, workspaceIds },
        ),
      },
    });
    return from;
  },
});
export const finish = internalMutation({
  args: {
    ...bookScope,
    from: bookScope.workspaceId,
    keys: v.array(v.string()),
  },
  handler: async (ctx, { bookId, workspaceId, from, keys }) => {
    const { book, target } = await check(ctx, bookId, workspaceId);
    const copied = new Set(keys);
    const changed = "The book changed while it was moving. Try again.";
    if (book.workspaceId !== from) throw new ConvexError(changed);
    const start = prefix({ workspaceId: from, bookId }).length;
    const path = prefix({ workspaceId, bookId });
    const move = (key: string) => {
      if (!copied.has(key)) throw new ConvexError(changed);
      return path + key.slice(start);
    };
    const moveAny = (key?: string) => (key ? move(key) : undefined);
    const now = Date.now();
    for (const item of await ctx.db
      .query("characters")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("characters", item._id, {
        workspaceId,
        referencePhotoKey: moveAny(item.referencePhotoKey),
        sheetImageKey: moveAny(item.sheetImageKey),
      });
    for (const item of await ctx.db
      .query("pages")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("pages", item._id, { workspaceId });
    for (const item of await ctx.db
      .query("pageVersions")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("pageVersions", item._id, {
        workspaceId,
        imageKey: move(item.imageKey),
        referenceKeys: item.referenceKeys.map(move),
      });
    for (const item of await ctx.db
      .query("bookExports")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("bookExports", item._id, {
        workspaceId,
        pdfKey: moveAny(item.pdfKey),
      });
    for (const item of await ctx.db
      .query("usageEvents")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("usageEvents", item._id, { workspaceId });
    for (const item of await ctx.db
      .query("scienceNotes")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("scienceNotes", item._id, { workspaceId });
    for (const item of await ctx.db
      .query("sciencePictures")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("sciencePictures", item._id, {
        workspaceId,
        key: move(item.key),
      });
    for (const item of await ctx.db
      .query("sciencePages")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .collect())
      await ctx.db.patch("sciencePages", item._id, {
        workspaceId,
        key: move(item.key),
      });
    await ctx.db.patch("books", bookId, {
      workspaceId,
      coverKey: moveAny(book.coverKey),
      authorOnly: target.personal ? undefined : true,
      editors: undefined,
      updatedAt: now,
    });
    return target.slug;
  },
});
// Copy the files first, so the book works in one library or the other.
export const move = action({
  args: bookScope,
  handler: async (ctx, { bookId, workspaceId }): Promise<string> => {
    const from: Id<"workspaceAccounts"> = await ctx.runMutation(
      internal.moves.begin,
      { bookId, workspaceId },
    );
    const keys = await storage({ workspaceId: from, bookId }).copy({
      workspaceId,
      bookId,
    });
    return ctx.runMutation(internal.moves.finish, {
      bookId,
      workspaceId,
      from,
      keys,
    });
  },
});
export const location = internalQuery({
  args: { bookId: bookScope.bookId },
  handler: async (ctx, { bookId }) =>
    (await ctx.db.get("books", bookId))?.workspaceId ?? null,
});
// Delete the copies in the libraries that the book left.
export const cleanup = internalAction({
  args: {
    bookId: bookScope.bookId,
    workspaceIds: libraries,
    attempt: v.optional(v.number()),
  },
  handler: async (ctx, { bookId, workspaceIds, attempt = 0 }) => {
    const current = await ctx.runQuery(internal.moves.location, { bookId });
    try {
      for (const workspaceId of workspaceIds)
        if (workspaceId !== current)
          await storage({ workspaceId, bookId }).clear();
    } catch (error) {
      if (attempt >= 5) throw error;
      await ctx.runMutation(internal.moves.retryCleanup, {
        bookId,
        workspaceIds,
        attempt: attempt + 1,
      });
    }
  },
});
export const retryCleanup = internalMutation({
  args: {
    bookId: bookScope.bookId,
    workspaceIds: libraries,
    attempt: v.number(),
  },
  handler: async (ctx, args) => {
    const job = await ctx.scheduler.runAfter(
      10 * MINUTE,
      internal.moves.cleanup,
      args,
    );
    const { bookId, workspaceIds } = args;
    if (await ctx.db.get("books", bookId))
      await ctx.db.patch("books", bookId, { leftovers: { job, workspaceIds } });
  },
});
