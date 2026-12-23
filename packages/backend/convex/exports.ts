import { vWorkflowId } from "@convex-dev/workflow";
import { v } from "convex/values";
import { canPrint } from "../catalog";
import { internalMutation } from "./_generated/server";
import { checkPageLimit, load, owned } from "./access";
import { format, workflowScope } from "./schema";
export const begin = internalMutation({
  args: { ...workflowScope, workflowId: vWorkflowId, format },
  handler: async (ctx, a) => {
    const { book, pages, latest } = await load(ctx, a);
    checkPageLimit(book, pages.length);
    if (a.format === "print" && !canPrint(book.edition))
      throw Error("Print-shop PDF unavailable");
    if (
      book.activeWorkflowId !== a.workflowId ||
      !book.coverKey ||
      pages.length !== book.targetPageCount ||
      pages.some((p) => p.version?.tier !== "final")
    )
      throw Error("Final artwork required");
    return ctx.db.insert("bookExports", {
      bookId: a.bookId,
      workspaceId: a.workspaceId,
      createdBy: a.actorId,
      versionNumber: (latest?.versionNumber ?? 0) + 1,
      revision: book.revision,
      format: a.format,
      status: "rendering",
      pageCount: pages.length + 1,
      createdAt: Date.now(),
    });
  },
});
export const complete = internalMutation({
  args: {
    ...workflowScope,
    workflowId: vWorkflowId,
    exportId: v.id("bookExports"),
    pdfKey: v.string(),
    fileSizeBytes: v.number(),
  },
  handler: async (ctx, a) => {
    const book = owned(await ctx.db.get("books", a.bookId), a.workspaceId);
    const item = owned(
      await ctx.db.get("bookExports", a.exportId),
      a.workspaceId,
    );
    if (
      book.activeWorkflowId !== a.workflowId ||
      item.bookId !== book._id ||
      book.status === "deleting"
    )
      throw Error("Inactive export");
    await ctx.db.patch("bookExports", item._id, {
      status: "ready",
      pdfKey: a.pdfKey,
      fileSizeBytes: a.fileSizeBytes,
      errorMessage: undefined,
    });
  },
});
