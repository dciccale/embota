import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import {
  action,
  internalAction,
  internalMutation,
  mutation,
} from "./_generated/server";
import { owned, requireUserId } from "./access";
import { workflow } from "./jobs";
import { owner } from "./schema";
import { prefix, storage, validateKey } from "./storage";
export const sign = action({
  args: { bookId: v.id("books"), keys: v.array(v.string()) },
  handler: async (ctx, { bookId, keys }): Promise<Record<string, string>> => {
    const userId = await requireUserId(ctx);
    const scope = { userId, bookId };
    const book = await ctx.runQuery(internal.books.check, scope);
    if (book.status === "deleting" || keys.length > 64)
      throw Error("Assets unavailable");
    const store = storage(scope);
    return Object.fromEntries(
      await Promise.all(
        keys.map(async (key) => [
          key,
          await store.sign(validateKey(scope, key)),
        ]),
      ),
    );
  },
});
export const reference = action({
  args: {
    bookId: v.id("books"),
    characterId: v.id("characters"),
    bytes: v.bytes(),
  },
  handler: async (ctx, { bookId, characterId, bytes }): Promise<void> => {
    const userId = await requireUserId(ctx);
    const scope = { userId, bookId };
    const book = await ctx.runQuery(internal.books.check, scope);
    const image = new Uint8Array(bytes);
    const png =
      image[0] === 137 && image[1] === 80 && image[2] === 78 && image[3] === 71;
    if (
      book.status !== "awaiting_character_approval" ||
      bytes.byteLength > 900000 ||
      (!png && !(image[0] === 255 && image[1] === 216))
    )
      throw new ConvexError(
        "Choose a PNG or JPEG under 900 KB during character review.",
      );
    const key =
      prefix(scope) +
      "references/upload-" +
      characterId +
      "-" +
      crypto.randomUUID() +
      (png ? ".png" : ".jpg");
    await ctx.runMutation(internal.assets.checkCharacter, {
      ...scope,
      characterId,
    });
    await storage(scope).put(key, image);
    await ctx.runMutation(internal.assets.checkCharacter, {
      ...scope,
      characterId,
      key,
    });
  },
});
export const checkCharacter = internalMutation({
  args: {
    ...owner,
    characterId: v.id("characters"),
    key: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const book = owned(await ctx.db.get("books", a.bookId), a.userId);
    const c = owned(await ctx.db.get("characters", a.characterId), a.userId);
    if (book.status !== "awaiting_character_approval" || c.bookId !== a.bookId)
      throw Error("Review closed");
    if (a.key)
      await ctx.db.patch("characters", c._id, {
        referencePhotoKey: a.key,
        sheetImageKey: undefined,
        updatedAt: Date.now(),
      });
  },
});
export const remove = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }): Promise<void> => {
    const userId = await requireUserId(ctx);
    owned(await ctx.db.get("books", bookId), userId);
    await ctx.scheduler.runAfter(0, internal.assets.purge, { userId, bookId });
  },
});
const deletion = { userId: v.string(), bookId: v.optional(v.id("books")) };
export const freeze = internalMutation({
  args: deletion,
  handler: async (ctx, a) => {
    const list = a.bookId
      ? [owned(await ctx.db.get("books", a.bookId), a.userId)]
      : await ctx.db
          .query("books")
          .withIndex("by_userId", (q) => q.eq("userId", a.userId))
          .take(25);
    for (const b of list) {
      if (b.activeWorkflowId && b.status !== "deleting") {
        if (b.status !== "failed")
          await workflow.cancel(ctx, b.activeWorkflowId);
        await workflow.cleanup(ctx, b.activeWorkflowId);
      }
      await ctx.db.patch("books", b._id, {
        status: "deleting",
        activeWorkflowId: undefined,
      });
    }
    return list.map((b) => b._id);
  },
});
export const purge = internalAction({
  args: deletion,
  handler: async (ctx, a): Promise<void> => {
    const ids = await ctx.runMutation(internal.assets.freeze, a);
    try {
      for (const bookId of ids) {
        const scope = { userId: a.userId, bookId };
        await storage(scope).clear();
        while (!(await ctx.runMutation(internal.assets.drop, scope))) {}
      }
      if (!a.bookId) {
        if (ids.length === 25)
          await ctx.scheduler.runAfter(0, internal.assets.purge, a);
        else {
          await storage(a).clear();
          await ctx.runMutation(internal.assets.removeSettings, {
            userId: a.userId,
          });
        }
      }
    } catch {
      await ctx.scheduler.runAfter(60000, internal.assets.purge, a);
    }
  },
});
export const removeSettings = internalMutation({
  args: { userId: v.string() },
  handler: async (ctx, a) => {
    const settings = await ctx.db
      .query("settings")
      .withIndex("by_userId", (q) => q.eq("userId", a.userId))
      .take(100);
    for (const s of settings) await ctx.db.delete("settings", s._id);
  },
});
export const drop = internalMutation({
  args: owner,
  handler: async (ctx, a) => {
    const b = owned(await ctx.db.get("books", a.bookId), a.userId);
    if (b.status !== "deleting") throw Error("Deletion not started");
    for (const table of [
      "characters",
      "pages",
      "pageVersions",
      "usageEvents",
      "bookExports",
    ] as const) {
      const batch = await ctx.db
        .query(table)
        .withIndex("by_bookId", (q) => q.eq("bookId", a.bookId))
        .take(100);
      for (const item of batch) await ctx.db.delete(owned(item, a.userId)._id);
      if (batch.length === 100) return false;
    }
    await ctx.db.delete("books", b._id);
    // A canceled action can still finish an R2 upload. Sweep this deleted
    // book's prefix once the maximum action lifetime has elapsed.
    await ctx.scheduler.runAfter(11 * 60_000, internal.assets.sweep, a);
    return true;
  },
});
export const sweep = internalAction({
  args: { ...owner, attempt: v.optional(v.number()) },
  handler: async (ctx, { attempt = 0, ...scope }): Promise<void> => {
    try {
      await storage(scope).clear();
    } catch (error) {
      if (attempt >= 3) throw error;
      await ctx.scheduler.runAfter(
        60_000 * 2 ** attempt,
        internal.assets.sweep,
        {
          ...scope,
          attempt: attempt + 1,
        },
      );
    }
  },
});
