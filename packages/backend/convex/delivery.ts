import { worldOf } from "@embota/worlds";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { mailConfig, sendMail } from "./mail";
import { deleted } from "./workspaces";

// Claim the first completed export in the same transaction that finishes the book.
// Preview workflows start before the purchase, so resolve the payer from the order.
export async function queueReadyEmail(ctx: MutationCtx, book: Doc<"books">) {
  const translatedOrder = await ctx.db
    .query("orders")
    .withIndex("by_translatedBookId", (q) => q.eq("translatedBookId", book._id))
    .filter((q) =>
      q.and(q.eq(q.field("status"), "paid"), q.eq(q.field("plan"), "language")),
    )
    .first();
  const order =
    translatedOrder ??
    (book.edition === "mini" ||
    book.edition === "plus" ||
    book.edition === "pro"
      ? await ctx.db
          .query("orders")
          .withIndex("by_book", (q) => q.eq("bookId", book._id))
          .filter((q) =>
            q.and(
              q.eq(q.field("status"), "paid"),
              q.eq(q.field("plan"), book.edition),
            ),
          )
          .first()
      : null);
  if (!order || order.readyEmail || order.workspaceId !== book.workspaceId)
    return;
  const pdf = await ctx.db
    .query("bookExports")
    .withIndex("by_bookId", (q) => q.eq("bookId", book._id))
    .order("desc")
    .first();
  if (pdf?.status !== "ready" || !pdf.pdfKey || pdf.format !== "digital")
    return;
  await ctx.db.patch("orders", order._id, { readyEmail: "queued" });
  await ctx.scheduler.runAfter(0, internal.delivery.send, {
    orderId: order._id,
  });
}

const args = { orderId: v.id("orders") };
export const recipient = internalQuery({
  args,
  handler: async (ctx, { orderId }) => {
    const order = await ctx.db.get("orders", orderId);
    const targetBookId =
      order?.plan === "language" ? order.translatedBookId : order?.bookId;
    if (
      !order ||
      !targetBookId ||
      order.status !== "paid" ||
      order.readyEmail !== "queued"
    )
      return null;
    const book = await ctx.db.get("books", targetBookId);
    if (
      !book ||
      book.workspaceId !== order.workspaceId ||
      book.status === "deleting" ||
      book.status === "failed" ||
      (await deleted(ctx, order.actorId))
    )
      return null;
    const profile = await ctx.db
      .query("collaborators")
      .withIndex("by_userId", (q) => q.eq("userId", order.actorId))
      .unique();
    return {
      email: profile?.email,
      bookId: book._id,
      // Spanish has another word for a book that is not a story.
      noun: worldOf(book) === "science" ? "libro" : "cuento",
      es: (order.locale ?? book.language).startsWith("es"),
    };
  },
});
export const record = internalMutation({
  args: {
    ...args,
    state: v.union(v.literal("sent"), v.literal("failed"), v.literal("test")),
    attempt: v.number(),
  },
  handler: async (ctx, { orderId, state, attempt }) => {
    if ((await ctx.db.get("orders", orderId))?.readyEmail !== "queued") return;
    if (state === "failed" && attempt < 3) {
      await ctx.scheduler.runAfter(
        30000 * 4 ** attempt,
        internal.delivery.send,
        { orderId, attempt: attempt + 1 },
      );
      return;
    }
    await ctx.db.patch("orders", orderId, { readyEmail: state });
  },
});
export const send = internalAction({
  args: { ...args, attempt: v.optional(v.number()) },
  handler: async (ctx, { orderId, attempt = 0 }): Promise<void> => {
    const buyer = await ctx.runQuery(internal.delivery.recipient, { orderId });
    if (!buyer) return;
    const mail = mailConfig();
    let state: "sent" | "failed" | "test" = "failed";
    if (process.env.PLUNK_TEST_MODE === "true") state = "test";
    else if (mail && buyer.email) {
      const subject = buyer.es
        ? `Tu ${buyer.noun} de Embota está listo`
        : "Your Embota book is ready";
      const link = mail.origin + "/app/books/" + buyer.bookId;
      state = await sendMail(mail, {
        id: "embota-ready/" + buyer.bookId,
        to: buyer.email,
        subject,
        body:
          "<p>" +
          subject +
          '.</p><p><a href="' +
          link +
          '">' +
          (buyer.es ? `Abrir mi ${buyer.noun}` : "Open my book") +
          "</a></p>",
      });
    }
    await ctx.runMutation(internal.delivery.record, {
      orderId,
      state,
      attempt,
    });
  },
});
