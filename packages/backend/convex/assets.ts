import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  type MutationCtx,
  mutation,
} from "./_generated/server";
import { deletionBlock, owned } from "./access";
import { workflow } from "./jobs";
import { bookScope } from "./schema";
import { prefix, storage, validateKey } from "./storage";
import { requireWorkspace } from "./workspaces";
export const sign = action({
  args: { bookId: v.id("books"), keys: v.array(v.string()) },
  handler: async (ctx, { bookId, keys }): Promise<Record<string, string>> => {
    const book = await ctx.runQuery(internal.books.check, { bookId });
    const scope = { workspaceId: book.workspaceId, bookId };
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
    const book = await ctx.runQuery(internal.books.check, { bookId });
    const scope = { workspaceId: book.workspaceId, bookId };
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
    ...bookScope,
    characterId: v.id("characters"),
    key: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const { workspaceId, actorId } = await requireWorkspace(ctx);
    if (a.workspaceId !== workspaceId)
      throw new ConvexError("Workspace unavailable.");
    const book = owned(await ctx.db.get("books", a.bookId), a.workspaceId);
    const c = owned(
      await ctx.db.get("characters", a.characterId),
      a.workspaceId,
    );
    if (book.status !== "awaiting_character_approval" || c.bookId !== a.bookId)
      throw Error("Review closed");
    if (a.key) {
      await ctx.db.patch("books", book._id, {
        updatedBy: actorId,
        updatedAt: Date.now(),
      });
      await ctx.db.patch("characters", c._id, {
        referencePhotoKey: validateKey(a, a.key),
        sheetImageKey: undefined,
        updatedAt: Date.now(),
      });
    }
  },
});
async function freezeBook(ctx: MutationCtx, book: Doc<"books">) {
  if (book.status === "deleting") return;
  if (book.activeWorkflowId) {
    if (book.status !== "failed")
      await workflow.cancel(ctx, book.activeWorkflowId);
    await workflow.cleanup(ctx, book.activeWorkflowId);
  }
  await ctx.db.patch("books", book._id, {
    status: "deleting",
    activeWorkflowId: undefined,
    activity: undefined,
  });
}
export const remove = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }): Promise<void> => {
    const { workspaceId, actorId, role } = await requireWorkspace(ctx);
    const book = owned(await ctx.db.get("books", bookId), workspaceId);
    if (role === "member" && book.createdBy !== actorId)
      throw new ConvexError(
        "Only the author or a workspace manager can delete this book.",
      );
    const reason = deletionBlock(book);
    if (reason) throw new ConvexError(reason);
    // Reserve deletion in the same transaction so checkout and generation can't start.
    await freezeBook(ctx, book);
    await ctx.scheduler.runAfter(0, internal.assets.purge, {
      workspaceId,
      bookId,
    });
  },
});
const deletion = {
  workspaceId: bookScope.workspaceId,
  bookId: v.optional(v.id("books")),
};
export const freeze = internalMutation({
  args: deletion,
  handler: async (ctx, a) => {
    const target = a.bookId ? await ctx.db.get("books", a.bookId) : null;
    // A scheduled retry must never initiate deletion of a live book.
    if (a.bookId)
      return target && owned(target, a.workspaceId).status === "deleting"
        ? [a.bookId]
        : [];
    const list = await ctx.db
      .query("books")
      .withIndex("by_workspaceId_updatedAt", (q) =>
        q.eq("workspaceId", a.workspaceId),
      )
      .take(25);
    for (const book of list) await freezeBook(ctx, book);
    return list.map((b) => b._id);
  },
});
export const purge = internalAction({
  args: deletion,
  handler: async (ctx, a): Promise<void> => {
    try {
      const ids = await ctx.runMutation(internal.assets.freeze, a);
      for (const bookId of ids) {
        const scope = { workspaceId: a.workspaceId, bookId };
        await storage(scope).clear();
        while (!(await ctx.runMutation(internal.assets.drop, scope))) {}
      }
      if (!a.bookId) {
        if (ids.length === 25)
          await ctx.scheduler.runAfter(0, internal.assets.purge, a);
        else await storage(a).clear();
      }
    } catch {
      await ctx.scheduler.runAfter(60000, internal.assets.purge, a);
    }
  },
});
export const drop = internalMutation({
  args: bookScope,
  handler: async (ctx, a) => {
    const target = await ctx.db.get("books", a.bookId);
    if (!target) return true;
    const b = owned(target, a.workspaceId);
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
      for (const item of batch)
        await ctx.db.delete(owned(item, a.workspaceId)._id);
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
  args: { ...bookScope, attempt: v.optional(v.number()) },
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
