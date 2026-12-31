import { DAY, HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import {
  isBookLanguage,
  manuscriptTooLong,
  sameLanguage,
} from "@embota/world-stories";
import { worldOf } from "@embota/worlds";
import { ConvexError, v } from "convex/values";
import { isPack, isPaid, minPages, offers, sciencePlan } from "../catalog";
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
import { load, owned, type WorkflowScope } from "./access";
import { workflow } from "./jobs";
import { packBalance, packs } from "./redraws";
import { plan, purchase } from "./schema";
import { start as startScience } from "./science/books";
import { prefix, validateKey } from "./storage";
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
// Check a draft before its page count is fixed by a preview or a purchase.
function requireLength(book: Doc<"books">) {
  if (book.targetPageCount < minPages)
    throw new ConvexError(
      "Your story is below the page minimum. Add pages to continue.",
    );
  requireFit(book);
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
    requireLength(book);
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
  handler: async (ctx, { bookId, plan, locale, targetLanguage }) => {
    if (!offers[plan].onSale)
      throw new ConvexError("This plan is not on sale.");
    if (isPack(plan) === !!bookId) throw new ConvexError("Invalid purchase.");
    if (plan !== "language" && targetLanguage !== undefined)
      throw new ConvexError("Invalid purchase.");
    if (
      plan === "language" &&
      (!targetLanguage || !isBookLanguage(targetLanguage))
    )
      throw new ConvexError("Choose a supported language.");
    const target = bookId
      ? await requireEdit(ctx, bookId, plan === "language" ? "stories" : "any")
      : null;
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
        existing.actorId !== actorId ||
        existing.targetLanguage !== targetLanguage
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
    if (book && plan === "language") {
      if (
        !targetLanguage ||
        !isPaid(book.edition) ||
        book.status !== "ready" ||
        book.activeWorkflowId ||
        !book.coverKey ||
        !book.coverSpec ||
        !book.styleSheet
      )
        throw new ConvexError("This purchase is unavailable for this book.");
      if (sameLanguage(book.language, targetLanguage))
        throw new ConvexError("Choose a different language from this book.");
      const { characters, pages } = await load(ctx, {
        workspaceId,
        bookId: book._id,
      });
      if (
        !characters[0]?.sheetImageKey ||
        !pages.length ||
        pages.some((p) => p.version?.tier !== "final")
      )
        throw new ConvexError(
          "Finish all illustrations before translating this book.",
        );
    } else if (book) {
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
      if (book.status === "draft" && !science) requireLength(book);
    }
    const orderId = await ctx.db.insert("orders", {
      workspaceId,
      bookId,
      targetLanguage,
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
    paidCents: v.optional(v.number()),
    currency: v.string(),
    orgId: v.string(),
    bookId: v.optional(v.string()),
    targetLanguage: v.optional(v.string()),
    plan,
  },
  handler: async (ctx, a): Promise<void> => {
    const order = await ctx.db.get("orders", a.orderId);
    if (order?.status !== "pending") return;
    const { workspaceId, actorId, bookId, plan } = order;
    const paidCents = a.paidCents ?? a.cents;
    if (
      order.sessionId !== a.sessionId ||
      a.orgId !== workspaceId ||
      a.bookId !== bookId ||
      a.targetLanguage !== order.targetLanguage ||
      a.plan !== plan ||
      a.currency !== "eur" ||
      a.cents !== order.cents ||
      !Number.isInteger(paidCents) ||
      paidCents < 0 ||
      paidCents > order.cents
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
      const refundNeeded = a.paid && !account && paidCents > 0;
      if (refundNeeded)
        console.error("Refund needed: deleted buyer", { orderId: order._id });
      await ctx.db.patch("orders", order._id, {
        status: !a.paid
          ? "expired"
          : account
            ? "paid"
            : refundNeeded
              ? "refund_due"
              : "expired",
        ...(a.paid ? { paidCents } : {}),
      });
      return;
    }
    if (!bookId) throw Error("Invalid book order.");
    const target = await ctx.db.get("books", bookId);
    if (!target || target.status === "deleting" || !account) {
      const refundNeeded = a.paid && paidCents > 0;
      if (refundNeeded)
        console.error("Refund needed: payment for a deleted book", {
          orderId: order._id,
          sessionId: a.sessionId,
        });
      await ctx.db.patch("orders", order._id, {
        status: refundNeeded ? "refund_due" : "expired",
        ...(a.paid ? { paidCents } : {}),
      });
      return;
    }
    const book = owned(target, workspaceId);
    if (book.pendingOrder !== order._id) throw Error("Unexpected order.");
    if (plan === "language") {
      if (!order.targetLanguage || !isBookLanguage(order.targetLanguage))
        throw Error("Invalid language order.");
      await ctx.db.patch("books", bookId, { pendingOrder: undefined });
      if (!a.paid) {
        await ctx.db.patch("orders", order._id, { status: "expired" });
        return;
      }
      const { characters, pages } = await load(ctx, { workspaceId, bookId });
      const sheetKey = characters[0]?.sheetImageKey;
      if (
        !isPaid(book.edition) ||
        !book.coverKey ||
        !book.coverSpec ||
        !book.styleSheet ||
        !sheetKey ||
        !pages.length ||
        pages.some((p) => p.version?.tier !== "final")
      ) {
        const refundNeeded = paidCents > 0;
        if (refundNeeded)
          console.error("Refund needed: incomplete book for translation", {
            orderId: order._id,
            bookId,
          });
        await ctx.db.patch("orders", order._id, {
          status: refundNeeded ? "refund_due" : "expired",
          paidCents,
        });
        return;
      }
      const now = Date.now();
      const targetLanguage = order.targetLanguage;
      const newBookId = await ctx.db.insert("books", {
        world: "stories",
        composition: book.composition,
        userPrompt: book.userPrompt,
        keepNarration: book.keepNarration,
        ageGroup: book.ageGroup,
        language: targetLanguage,
        targetPageCount: pages.length,
        aspectRatio: book.aspectRatio,
        artStylePreset: book.artStylePreset,
        workspaceId,
        createdBy: book.authorOnly ? book.createdBy : actorId,
        updatedBy: actorId,
        title: book.title,
        authorOnly: book.authorOnly,
        editors: book.editors,
        narration: book.narration,
        styleSheet: book.styleSheet,
        coverSpec: book.coverSpec,
        sheetVersion: book.sheetVersion,
        coverVersion: Math.max(book.coverVersion ?? 1, 1),
        status: "generating_finals",
        activity: "translate",
        totalCostMicros: 0,
        createdAt: now,
        updatedAt: now,
        revision: 0,
        reviewStoryboard: false,
        edition: book.edition,
        redraws: offers.language.redraws,
        sourceBookId: book._id,
        copyingFrom: { workspaceId, bookId: book._id },
      });
      const sourceScope = { workspaceId, bookId: book._id };
      const fromPrefix = prefix(sourceScope);
      const toPrefix = prefix({ workspaceId, bookId: newBookId });
      const sourceKeySet = new Set<string>();
      const remap = (key: string) => {
        validateKey(sourceScope, key);
        sourceKeySet.add(key);
        return toPrefix + key.slice(fromPrefix.length);
      };
      const sourceCoverKey = remap(book.coverKey);
      const mappedSheetKey = remap(sheetKey);
      for (const c of characters) {
        await ctx.db.insert("characters", {
          workspaceId,
          bookId: newBookId,
          createdBy: actorId,
          slug: c.slug,
          name: c.name,
          role: c.role,
          description: c.description,
          artNote: c.artNote,
          referencePhotoKey: c.referencePhotoKey
            ? remap(c.referencePhotoKey)
            : undefined,
          sheetImageKey: c.sheetImageKey
            ? remap(c.sheetImageKey)
            : mappedSheetKey,
          sheetVersion: c.sheetVersion,
          approved: true,
          updatedAt: now,
        });
      }
      for (const page of pages) {
        const version = page.version;
        if (!version) throw Error("Missing page version");
        const pageId = await ctx.db.insert("pages", {
          workspaceId,
          bookId: newBookId,
          createdBy: actorId,
          pageNumber: page.pageNumber,
          layout: page.layout,
          vignettes: page.vignettes,
          versionCount: 1,
          status: version.qaPassed === false ? "qa_flagged" : "ready",
          updatedAt: now,
        });
        const versionId = await ctx.db.insert("pageVersions", {
          workspaceId,
          bookId: newBookId,
          createdBy: actorId,
          pageId,
          versionNumber: 1,
          tier: "final",
          kind: version.kind,
          model: version.model,
          promptUsed: version.promptUsed,
          editInstruction: version.editInstruction,
          referenceKeys: [mappedSheetKey],
          imageKey: remap(version.imageKey),
          width: version.width,
          height: version.height,
          costMicros: 0,
          qaPassed: version.qaPassed,
          qaSkipped: version.qaSkipped,
          qaIssues: version.qaIssues,
          lowCaptions: version.lowCaptions,
          createdAt: now,
        });
        await ctx.db.patch("pages", pageId, { activeVersionId: versionId });
      }
      const newContext = { workspaceId, actorId, bookId: newBookId };
      const activeWorkflowId = await workflow.start(
        ctx,
        internal.jobs.translateBookWorkflow,
        {
          ...newContext,
          sourceLanguage: book.language,
          sourceCoverKey,
          sourceKeys: [...sourceKeySet],
          queued: true,
        },
        {
          context: newContext,
          onComplete: internal.jobs.finish,
          startAsync: true,
        },
      );
      await ctx.db.patch("books", newBookId, { activeWorkflowId });
      await ctx.db.patch("orders", order._id, {
        status: "paid",
        paidCents,
        translatedBookId: newBookId,
      });
      return;
    }
    await ctx.db.patch("orders", order._id, {
      status: a.paid ? "paid" : "expired",
      ...(a.paid ? { paidCents } : {}),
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
