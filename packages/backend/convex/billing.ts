import { DAY, HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { manuscriptTooLong } from "@embota/story-engine";
import { ConvexError, v } from "convex/values";
import { offers } from "../catalog";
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
import { plan } from "./schema";
import { requireWorkspace } from "./workspaces";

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
    const { actorId, role } = await requireWorkspace(ctx);
    return {
      enabled: billingEnabled(),
      generationReady: generationReady(),
      checkout: checkoutMode(),
      owner: role === "owner",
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
      reviewStoryboard: true,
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
    reviewStoryboard: true,
    status: "generating_bible",
    updatedAt: Date.now(),
  });
}
export const preview = mutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const { workspaceId, actorId } = await requireWorkspace(ctx);
    if (!generationReady())
      throw new ConvexError("Book generation is temporarily unavailable.");
    const book = owned(await ctx.db.get("books", bookId), workspaceId);
    if (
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
    const { workspaceId, actorId } = await requireWorkspace(ctx);
    if (!generationReady())
      throw new ConvexError("Book generation is temporarily unavailable.");
    const book = owned(await ctx.db.get("books", bookId), workspaceId);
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
export async function reserveRedraw(ctx: MutationCtx, book: Doc<"books">) {
  if (!book.edition) return;
  if (!book.redraws || book.redraws < 1)
    throw new ConvexError("No redraws left for this book.");
  await ctx.db.patch("books", book._id, { pendingRedraw: true });
}
// Only for orders without a session. Nobody has their payment link yet.
async function expire(ctx: MutationCtx, order: Doc<"orders">) {
  await ctx.db.patch("orders", order._id, { status: "expired" });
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
export const purchase = { bookId: v.id("books"), plan };
// Returns false when Stripe must cancel the checkout first.
export const abandon = internalMutation({
  args: { bookId: v.id("books") },
  handler: async (ctx, { bookId }) => {
    const { workspaceId, role } = await requireWorkspace(ctx);
    if (role !== "owner")
      throw new ConvexError("Only the workspace owner can purchase.");
    const book = owned(await ctx.db.get("books", bookId), workspaceId);
    const order = book.pendingOrder
      ? await ctx.db.get("orders", book.pendingOrder)
      : null;
    if (order?.sessionId) return false;
    if (order) await expire(ctx, order);
    return true;
  },
});
export const reserve = internalMutation({
  args: purchase,
  handler: async (ctx, { bookId, plan }) => {
    const { workspaceId, actorId, role } = await requireWorkspace(ctx);
    if (role !== "owner")
      throw new ConvexError("Only the workspace owner can purchase.");
    const b = owned(await ctx.db.get("books", bookId), workspaceId);
    if (b.pendingOrder) {
      const existing = await ctx.db.get("orders", b.pendingOrder);
      if (existing?.plan !== plan || existing.status !== "pending")
        throw new ConvexError("Finish or cancel the current checkout first.");
      // Stripe remembers a request for 24 hours. Start a new order before then.
      const stale = Date.now() - existing._creationTime > 23 * HOUR;
      if (existing.sessionId || !stale) return existing;
      await expire(ctx, existing);
    }
    const valid =
      plan === "upgrade"
        ? b.edition === "storybook" &&
          b.status === "awaiting_storyboard_approval"
        : plan === "redraws"
          ? (b.edition === "storybook" || b.edition === "studio") &&
            !b.redraws &&
            ["ready", "awaiting_character_approval"].includes(b.status)
          : (b.edition === "unpaid" && b.status === "draft") ||
            (b.edition === "preview" &&
              (b.status === "plan_ready" || b.status === "preview_ready"));
    if (!valid)
      throw new ConvexError("This purchase is unavailable for this book.");
    if (b.status === "draft") requireFit(b);
    const orderId = await ctx.db.insert("orders", {
      workspaceId,
      bookId,
      actorId,
      plan,
      cents: offers[plan].cents,
      status: "pending",
    });
    await ctx.db.patch("books", bookId, { pendingOrder: orderId });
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
    bookId: v.string(),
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
    const target = await ctx.db.get("books", bookId);
    if (
      !target ||
      target.status === "deleting" ||
      !(await ctx.db.get("workspaceAccounts", workspaceId))
    ) {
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
    } else await start(ctx, { workspaceId, actorId, bookId }, book, false);
  },
});
