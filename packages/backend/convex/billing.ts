import { DAY, HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { manuscriptTooLong } from "@embota/world-stories";
import { worldOf } from "@embota/worlds";
import { ConvexError, v } from "convex/values";
import { isPack, offers, sciencePlan } from "../catalog";
import { checkoutMode, developmentSite, generationReady } from "../stripe";
import { components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { owned, type WorkflowScope } from "./access";
import { workflow } from "./jobs";
import { packBalance, packs } from "./redraws";
import { plan, purchase } from "./schema";
import { start as startScience } from "./science/books";
import { actor, ensureWorkspace, requireBook, requireEdit } from "./workspaces";

const limits = new RateLimiter(components.rateLimiter, {
  previews: { kind: "fixed window", rate: 100, period: DAY },
});
export function billingEnabled() {
  return (
    process.env.CONVEX_SITE_URL !== developmentSite ||
    !!process.env.STRIPE_SECRET_KEY
  );
}
export function requireFit(book: Parameters<typeof manuscriptTooLong>[0]) {
  if (manuscriptTooLong(book))
    throw new ConvexError(
      "Your manuscript doesn’t fit in this book. Add pages, choose another composition or let the storyteller adapt it.",
    );
}
async function trial(ctx: QueryCtx, actorId: string) {
  return ctx.db
    .query("trials")
    .withIndex("by_actor", (q) => q.eq("actorId", actorId))
    .unique();
}
export const options = query({
  args: {},
  handler: async (ctx) => {
    const actorId = await actor(ctx);
    return {
      packBalance: await packBalance(ctx, actorId),
      enabled: billingEnabled(),
      generationReady: generationReady(),
      checkout: checkoutMode(),
      verified: (await ctx.auth.getUserIdentity())?.emailVerified === true,
      used: !!(await trial(ctx, actorId)),
    };
  },
});
async function start(
  ctx: MutationCtx,
  context: WorkflowScope,
  book: Doc<"books">,
  preview: boolean,
) {
  const activeWorkflowId = await workflow.start(
    ctx,
    internal.jobs.createBookWorkflow,
    {
      ...context,
      keepNarration: book.keepNarration,
      automatic: book.miniDraft,
      reviewStoryboard: !book.miniDraft,
      preview,
      planFirst: preview,
      checkSample: preview,
      finishing: { autoRepair: true, skipDrafts: true },
      queued: true,
    },
    { context, onComplete: internal.jobs.finish, startAsync: true },
  );
  await ctx.db.patch("books", book._id, {
    activeWorkflowId,
    reviewStoryboard: !book.miniDraft,
    status: "generating_bible",
    updatedAt: Date.now(),
  });
}
export const preview = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const { workspaceId, actorId, book } = await requireEdit(ctx, bookId);
    if (!generationReady())
      throw new ConvexError("Book generation is temporarily unavailable.");
    if (
      book.miniDraft ||
      book.edition !== "unpaid" ||
      book.status !== "draft" ||
      book.pendingOrder ||
      book.createdBy !== actorId
    )
      throw new ConvexError("Preview unavailable.");
    requireFit(book);
    if (
      !(await ctx.auth.getUserIdentity())?.emailVerified ||
      (await trial(ctx, actorId))
    )
      throw new ConvexError("One preview per verified account.");
    const { ok } = await limits.limit(ctx, "previews");
    if (!ok)
      throw new ConvexError(
        "Today's preview limit has been reached. Try again tomorrow.",
      );
    await ctx.db.insert("trials", { actorId, bookId });
    await ctx.db.patch("books", bookId, { edition: "preview" });
    await start(ctx, { workspaceId, actorId, bookId }, book, true);
  },
});
export const grantTestSampleRedraws = internalMutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    if (process.env.CONVEX_SITE_URL !== developmentSite)
      throw Error("Test redraws are development only.");
    const book = await ctx.db.get("books", bookId);
    if (
      book?.edition !== "preview" ||
      book.status !== "preview_ready" ||
      !book.activeWorkflowId ||
      !book.sampleRedrawn ||
      book.pendingOrder
    )
      throw Error("Expected a completed sample redraw.");
    await ctx.db.patch("books", bookId, { testSampleRedraws: 3 });
  },
});
export const illustrateSample = mutation({
  args: {
    bookId: v.id("books"),
    revision: v.number(),
    redraw: v.optional(v.boolean()),
  },
  handler: async (ctx, { bookId, revision, redraw }) => {
    const { actorId, book } = await requireEdit(ctx, bookId);
    if (!generationReady())
      throw new ConvexError("Book generation is temporarily unavailable.");
    const testRedraws =
      process.env.CONVEX_SITE_URL === developmentSite
        ? (book.testSampleRedraws ?? 0)
        : 0;
    if (
      book.status !== (redraw ? "preview_ready" : "plan_ready") ||
      (redraw && book.sampleRedrawn && testRedraws < 1) ||
      book.edition !== "preview" ||
      book.pendingOrder ||
      book.revision !== revision ||
      !book.activeWorkflowId ||
      book.createdBy !== actorId ||
      (await trial(ctx, actorId))?.bookId !== bookId
    )
      throw new ConvexError(
        "Reopen the book to check the latest sample status.",
      );
    await ctx.db.patch("books", bookId, {
      status:
        redraw && !book.sheetNeedsUpdate
          ? "generating_drafts"
          : "generating_bible",
      ...(redraw ? { sampleRedrawn: true } : {}),
      ...(redraw && book.sampleRedrawn
        ? { testSampleRedraws: testRedraws - 1 }
        : {}),
      updatedAt: Date.now(),
    });
    await workflow.sendEvent(ctx, {
      workflowId: book.activeWorkflowId,
      // Existing samples are already suspended at the purchase decision.
      name: redraw ? "purchase" : "sample",
      value: redraw
        ? book.sheetNeedsUpdate
          ? "redrawWithSheet"
          : "redraw"
        : true,
    });
  },
});
// Only for orders without a session. Nobody has their payment link yet.
async function expire(ctx: MutationCtx, order: Doc<"orders">) {
  await ctx.db.patch("orders", order._id, { status: "expired" });
  if (order.bookId)
    await ctx.db.patch("books", order.bookId, { pendingOrder: undefined });
}
// Stop the checkout of a book that is being deleted.
export async function closeCheckout(ctx: MutationCtx, book: Doc<"books">) {
  const order = book.pendingOrder
    ? await ctx.db.get("orders", book.pendingOrder)
    : null;
  if (order?.status !== "pending") return;
  if (order.sessionId)
    await ctx.scheduler.runAfter(0, internal.checkout.expire, {
      sessionId: order.sessionId,
    });
  else await expire(ctx, order);
}
// Return the bound order for Stripe cancellation, including retired offers.
export const abandon = internalMutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const { role, actorId, book } = await requireBook(ctx, bookId);
    const order = book.pendingOrder
      ? await ctx.db.get("orders", book.pendingOrder)
      : null;
    if (order && order.actorId !== actorId && role !== "owner")
      throw new ConvexError(
        "Only the person who started this checkout or the library owner can cancel it.",
      );
    if (order?.sessionId) return order;
    if (order) await expire(ctx, order);
    return null;
  },
});
export const reserve = internalMutation({
  args: purchase,
  handler: async (ctx, { bookId, plan, locale }) => {
    if (!offers[plan].onSale)
      throw new ConvexError("This plan is not on sale.");
    if (isPack(plan) === !!bookId) throw new ConvexError("Invalid purchase.");
    const target = bookId ? await requireEdit(ctx, bookId, "any") : null;
    const personal = await ensureWorkspace(ctx);
    const { workspaceId, actorId } = target ?? personal;
    const book = target?.book;
    const existing = book
      ? book.pendingOrder
        ? await ctx.db.get("orders", book.pendingOrder)
        : null
      : await ctx.db
          .query("orders")
          .withIndex("by_buyer_plan_status", (q) =>
            q.eq("actorId", actorId).eq("plan", plan).eq("status", "pending"),
          )
          .unique();
    if (existing) {
      if (
        existing.plan !== plan ||
        existing.status !== "pending" ||
        existing.actorId !== actorId
      )
        throw new ConvexError("Finish or cancel the current checkout first.");
      // Stripe remembers a request for 24 hours.
      if (
        existing.sessionId ||
        Date.now() - existing._creationTime <= 23 * HOUR
      )
        return existing;
      await expire(ctx, existing);
    }
    if (book) {
      const offer = offers[plan];
      const science = worldOf(book) === "science";
      if (
        (science && plan !== sciencePlan) ||
        (plan === "mini") !== !!book.miniDraft ||
        (plan === "mini" &&
          (book.edition !== "unpaid" ||
            book.targetPageCount < offers.mini.pages)) ||
        !("pages" in offer) ||
        !(
          (book.edition === "unpaid" && book.status === "draft") ||
          (book.edition === "preview" &&
            (book.status === "plan_ready" || book.status === "preview_ready"))
        )
      )
        throw new ConvexError("This purchase is unavailable for this book.");
      if (book.targetPageCount > offer.pages)
        throw new ConvexError(
          "Your story exceeds the page limit for this plan.",
        );
      if (book.status === "draft" && !science) requireFit(book);
    }
    const orderId = await ctx.db.insert("orders", {
      workspaceId,
      bookId,
      actorId,
      plan,
      locale,
      cents: offers[plan].cents,
      status: "pending",
    });
    if (bookId) await ctx.db.patch("books", bookId, { pendingOrder: orderId });
    const order = await ctx.db.get("orders", orderId);
    if (!order) throw Error("Order creation failed.");
    return order;
  },
});
export const bind = internalMutation({
  args: { orderId: v.id("orders"), sessionId: v.string() },
  handler: async (ctx, { orderId, sessionId }) => {
    const order = await ctx.db.get("orders", orderId);
    if (
      !order ||
      order.status !== "pending" ||
      (order.sessionId && order.sessionId !== sessionId)
    )
      throw new ConvexError("Checkout no longer available.");
    await ctx.db.patch("orders", orderId, { sessionId });
  },
});
export const settle = internalMutation({
  args: {
    orderId: v.id("orders"),
    sessionId: v.string(),
    paid: v.boolean(),
    cents: v.number(),
    currency: v.string(),
    orgId: v.string(),
    bookId: v.optional(v.string()),
    plan,
  },
  handler: async (ctx, a): Promise<void> => {
    const order = await ctx.db.get("orders", a.orderId);
    if (order?.status !== "pending") return;
    const { workspaceId, actorId, bookId, plan } = order;
    if (
      order.sessionId !== a.sessionId ||
      a.orgId !== workspaceId ||
      a.bookId !== bookId ||
      a.plan !== plan ||
      a.currency !== "eur" ||
      a.cents !== order.cents
    )
      throw Error("Checkout does not match order.");
    const account = await ctx.db.get("workspaceAccounts", workspaceId);
    if (isPack(plan)) {
      if (
        bookId ||
        (account &&
          (account.kind.type !== "personal" || account.kind.userId !== actorId))
      )
        throw Error("Invalid pack owner.");
      if (a.paid && account)
        await packs.grant(ctx, {
          owner: account._id,
          amount: offers[plan].redraws,
          key: "order:" + order._id,
          reference: order._id,
          reason: "Redraw pack",
        });
      if (a.paid && !account)
        console.error("Refund needed: deleted buyer", { orderId: order._id });
      await ctx.db.patch("orders", order._id, {
        status: !a.paid ? "expired" : account ? "paid" : "refund_due",
      });
      return;
    }
    if (!bookId || plan === "language") throw Error("Invalid book order.");
    const target = await ctx.db.get("books", bookId);
    if (!target || target.status === "deleting" || !account) {
      if (a.paid)
        console.error("Refund needed: payment for a deleted book", {
          orderId: order._id,
          sessionId: a.sessionId,
        });
      await ctx.db.patch("orders", order._id, {
        status: a.paid ? "refund_due" : "expired",
      });
      return;
    }
    const book = owned(target, workspaceId);
    if (book.pendingOrder !== order._id) throw Error("Unexpected order.");
    await ctx.db.patch("orders", order._id, {
      status: a.paid ? "paid" : "expired",
    });
    await ctx.db.patch("books", bookId, { pendingOrder: undefined });
    if (!a.paid) return;
    await ctx.db.patch("books", bookId, {
      redraws: (book.redraws ?? 0) + offers[plan].redraws,
      updatedAt: Date.now(),
    });
    if (plan === "redraws") return;
    await ctx.db.patch("books", bookId, {
      edition: plan === "upgrade" ? "studio" : plan,
    });
    if (plan === "upgrade") return;
    if (book.edition === "preview" && book.activeWorkflowId) {
      await ctx.db.patch("books", bookId, { status: "generating_bible" });
      await workflow.sendEvent(ctx, {
        workflowId: book.activeWorkflowId,
        name: book.status === "plan_ready" ? "sample" : "purchase",
        value: book.status === "preview_ready" && !book.sheetNeedsUpdate,
      });
    } else if (worldOf(book) === "science")
      await startScience(ctx, { workspaceId, actorId, bookId });
    else await start(ctx, { workspaceId, actorId, bookId }, book, false);
  },
});
