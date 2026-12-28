import { ConvexError } from "convex/values";
import { isPaid, offers } from "../catalog";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
export type BookScope = {
  workspaceId: Id<"workspaceAccounts">;
  bookId: Id<"books">;
};
export type WorkflowScope = BookScope & { actorId: string };
export function deletionBlock(
  book: Pick<Doc<"books">, "status" | "pendingOrder">,
) {
  if (book.pendingOrder) return "Cancel checkout before deleting this book.";
  if (book.status === "deleting") return "This book is already being deleted.";
  if (
    book.status.startsWith("generating_") ||
    book.status === "writing" ||
    book.status === "painting" ||
    book.status === "exporting_pdf"
  )
    return "Wait for processing to finish before deleting this book.";
  return null;
}
// A refused photo can also be replaced while the first sheet is still missing.
export function acceptsPhotos(
  book: Pick<Doc<"books">, "status" | "failedPictures">,
) {
  return (
    book.status === "awaiting_character_approval" ||
    (book.status === "failed" &&
      !!book.failedPictures?.some((p) => p.kind === "sheet"))
  );
}
export function appOrigin() {
  const { APP_ORIGIN: origin } = process.env;
  if (!origin) return null;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  return url.protocol === "https:" ||
    (url.hostname === "localhost" && url.protocol === "http:")
    ? url.origin
    : null;
}
export function owned<T extends { workspaceId: Id<"workspaceAccounts"> }>(
  doc: T | null,
  workspaceId: Id<"workspaceAccounts">,
) {
  if (!doc || doc.workspaceId !== workspaceId)
    throw new ConvexError("Book unavailable.");
  return doc;
}
export async function load(ctx: QueryCtx, { workspaceId, bookId }: BookScope) {
  if (!(await ctx.db.get("workspaceAccounts", workspaceId)))
    throw new ConvexError("Library unavailable.");
  const book = owned(await ctx.db.get("books", bookId), workspaceId);
  const characters = await ctx.db
    .query("characters")
    .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
    .take(12);
  const pages = await ctx.db
    .query("pages")
    .withIndex("by_bookId_pageNumber", (q) => q.eq("bookId", bookId))
    .take(offers.pro.pages);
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
    if (doc && owned(doc, workspaceId).bookId !== bookId)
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

export function checkPageLimit(book: Doc<"books">, count: number) {
  if (
    isPaid(book.edition) &&
    Math.max(book.targetPageCount, count) > offers[book.edition].pages
  )
    throw new ConvexError("Your story exceeds the page limit for this plan.");
}
// Block removing or moving a book while a new translation copies its artwork.
export async function hasActiveCopy(ctx: QueryCtx, bookId: Id<"books">) {
  const copies = await ctx.db
    .query("books")
    .withIndex("by_sourceBookId", (q) => q.eq("sourceBookId", bookId))
    .take(20);
  return copies.some(
    (copy) =>
      !!copy.copyingFrom &&
      copy.status !== "deleting" &&
      copy.status !== "failed",
  );
}
