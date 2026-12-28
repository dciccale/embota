import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
} from "./_generated/server";
import { acceptsPhotos, deletionBlock, hasActiveCopy, owned } from "./access";
import { closeCheckout } from "./billing";
import { workflow } from "./jobs";
import { packBalance, settleRedraw } from "./redraws";
import { bookScope } from "./schema";
import { fileName, prefix, storage, validateKey } from "./storage";
import { canDelete, requireBook, requireEdit } from "./workspaces";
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
          await store.sign(validateKey(scope, key), fileName(book, key)),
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
      !acceptsPhotos(book) ||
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
    const { book, actorId } = await requireEdit(ctx, a.bookId);
    owned(book, a.workspaceId);
    const c = owned(
      await ctx.db.get("characters", a.characterId),
      a.workspaceId,
    );
    if (!acceptsPhotos(book) || c.bookId !== a.bookId)
      throw Error("Review closed");
    // A new photo needs a new sheet. Without a redraw the book would be stuck.
    // A failed sheet is drawn again at no extra cost.
    if (
      book.status !== "failed" &&
      book.edition &&
      !book.redraws &&
      !(await packBalance(ctx, actorId))
    )
      throw new ConvexError("You need a redraw to use a new photo.");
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
// The saved pictures of one book at a time.
export const artwork = internalQuery({
  args: { cursor: v.union(v.null(), v.string()) },
  handler: async (ctx, { cursor }) => {
    const {
      page: [book],
      isDone,
      continueCursor,
    } = await ctx.db.query("books").paginate({ numItems: 1, cursor });
    const next = isDone ? null : continueCursor;
    if (!book || book.status === "deleting")
      return { scope: null, keys: [], next };
    const { _id: bookId, workspaceId } = book;
    const cast = await ctx.db
      .query("characters")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .take(12);
    const versions = await ctx.db
      .query("pageVersions")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .take(500);
    const keys = [
      book.coverKey,
      ...cast.map((c) => c.sheetImageKey),
      ...versions.map((v) => v.imageKey),
    ].filter((key) => key !== undefined);
    return { scope: { workspaceId, bookId }, keys: [...new Set(keys)], next };
  },
});
async function freezeBook(ctx: MutationCtx, book: Doc<"books">) {
  if (book.status === "deleting") return;
  await closeCheckout(ctx, book);
  await settleRedraw(ctx, book, false);
  if (book.activeWorkflowId) {
    if (book.status !== "failed")
      await workflow.cancel(ctx, book.activeWorkflowId);
    await workflow.cleanup(ctx, book.activeWorkflowId);
  }
  const pictures = await ctx.db
    .query("pictures")
    .withIndex("by_bookId", (q) => q.eq("bookId", book._id))
    .take(50);
  for (const picture of pictures) await ctx.db.delete("pictures", picture._id);
  await ctx.db.patch("books", book._id, {
    status: "deleting",
    activeWorkflowId: undefined,
    activity: undefined,
  });
}
export const remove = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }): Promise<void> => {
    const found = await requireBook(ctx, bookId);
    const { workspaceId, book } = found;
    if (!(await canDelete(ctx, found, book)))
      throw new ConvexError(
        book.authorOnly
          ? "Only the author can delete this book."
          : "Only the author or a library manager can delete this book.",
      );
    const reason = deletionBlock(book);
    if (reason) throw new ConvexError(reason);
    if (await hasActiveCopy(ctx, bookId))
      throw new ConvexError(
        "Wait a moment for the translation to finish preparing.",
      );
    // Reserve deletion in the same transaction so checkout and generation can't start.
    await freezeBook(ctx, book);
    await ctx.scheduler.runAfter(0, internal.assets.purge, {
      workspaceId,
      bookId,
    });
  },
});
export const deleting = internalQuery({
  args: bookScope,
  handler: async (ctx, a) => {
    const book = await ctx.db.get("books", a.bookId);
    return !!book && owned(book, a.workspaceId).status === "deleting";
  },
});
// Convex runs an action at most once. The resume job restarts a failed purge.
export const purge = internalAction({
  args: bookScope,
  handler: async (ctx, scope): Promise<void> => {
    // A repeated run must never delete the files of a live book.
    if (!(await ctx.runQuery(internal.assets.deleting, scope))) return;
    await storage(scope).clear();
    while (!(await ctx.runMutation(internal.assets.drop, scope))) {}
  },
});
export const resume = internalMutation({
  args: {},
  handler: async (ctx) => {
    const books = await ctx.db
      .query("books")
      .withIndex("by_status", (q) => q.eq("status", "deleting"))
      .take(100);
    for (const { workspaceId, _id: bookId } of books)
      await ctx.scheduler.runAfter(0, internal.assets.purge, {
        workspaceId,
        bookId,
      });
  },
});
// Scheduled mutations run exactly once, so every book of a closed workspace is reached.
export const closeWorkspace = internalMutation({
  args: {
    workspaceId: bookScope.workspaceId,
    cursor: v.union(v.null(), v.string()),
  },
  handler: async (ctx, { workspaceId, cursor }) => {
    if (await ctx.db.get("workspaceAccounts", workspaceId))
      throw Error("Workspace still open");
    const books = await ctx.db
      .query("books")
      .withIndex("by_workspaceId_updatedAt", (q) =>
        q.eq("workspaceId", workspaceId),
      )
      .paginate({ numItems: 25, cursor });
    for (const book of books.page) {
      await freezeBook(ctx, book);
      await ctx.scheduler.runAfter(0, internal.assets.purge, {
        workspaceId,
        bookId: book._id,
      });
    }
    if (books.isDone)
      await ctx.scheduler.runAfter(11 * 60_000, internal.assets.sweep, {
        workspaceId,
      });
    else
      await ctx.scheduler.runAfter(0, internal.assets.closeWorkspace, {
        workspaceId,
        cursor: books.continueCursor,
      });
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
      "scienceNotes",
      "sciencePictures",
      "sciencePages",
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
  args: {
    workspaceId: bookScope.workspaceId,
    bookId: v.optional(bookScope.bookId),
    attempt: v.optional(v.number()),
  },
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
