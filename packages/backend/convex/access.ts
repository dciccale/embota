import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
export type Owner = { userId: string; bookId: Id<"books"> };
export async function requireUserId(ctx: Pick<QueryCtx, "auth">) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.subject || !/^[a-zA-Z0-9_-]+$/.test(identity.subject))
    throw new ConvexError("Sign in first.");
  return identity.subject;
}
export function owned<T extends { userId: string }>(
  doc: T | null,
  userId: string,
) {
  if (!doc || doc.userId !== userId) throw new ConvexError("Book unavailable.");
  return doc;
}
export async function load(ctx: QueryCtx, { userId, bookId }: Owner) {
  const book = owned(await ctx.db.get("books", bookId), userId);
  const characters = await ctx.db
    .query("characters")
    .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
    .take(12);
  const pages = await ctx.db
    .query("pages")
    .withIndex("by_bookId_pageNumber", (q) => q.eq("bookId", bookId))
    .take(20);
  const latest = await ctx.db
    .query("bookExports")
    .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
    .order("desc")
    .first();
  const active = await Promise.all(
    pages.map((p) =>
      p.activeVersionId ? ctx.db.get("pageVersions", p.activeVersionId) : null,
    ),
  );
  for (const doc of [...characters, ...pages, ...active, latest])
    if (doc && owned(doc, userId).bookId !== bookId)
      throw new ConvexError("Wrong book");
  return {
    book,
    characters,
    pages: pages.map((p, i) => {
      const version = active[i];
      if (version && version.pageId !== p._id)
        throw new ConvexError("Wrong page");
      return { ...p, version };
    }),
    latest,
  };
}
