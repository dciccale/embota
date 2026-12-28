import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { vResultValidator, vWorkflowId } from "@convex-dev/workflow";
import {
  best,
  bookPages,
  checkId,
  openPoints,
  orderSchema,
  weights,
  writingSteps,
} from "@embota/world-science";
import { worldOf } from "@embota/worlds";
import { ConvexError, v } from "convex/values";
import { offers, sciencePlan } from "../../catalog";
import { generationReady } from "../../stripe";
import { components, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "../_generated/server";
import { owned, type WorkflowScope } from "../access";
import { billingEnabled } from "../billing";
import { queueReadyEmail } from "../delivery";
import { charge, savedOperation, workflow } from "../jobs";
import { bookScope, fault, label, usage, workflowScope } from "../schema";
import {
  bookAccess,
  canEdit,
  ensureWorkspace,
  requireEdit,
  requireWorkspace,
  summary,
} from "../workspaces";

const limiter = new RateLimiter(components.rateLimiter, {
  science: { kind: "token bucket", rate: 6, period: HOUR, capacity: 3 },
});
// A payment starts the book too, so nothing here can refuse it.
export async function start(ctx: MutationCtx, context: WorkflowScope) {
  const activeWorkflowId = await workflow.start(
    ctx,
    internal.science.workflow.book,
    context,
    { context, onComplete: internal.science.books.finish, startAsync: true },
  );
  await ctx.db.patch("books", context.bookId, {
    activeWorkflowId,
    status: "writing",
    updatedBy: context.actorId,
    updatedAt: Date.now(),
    failedStatus: undefined,
    errorMessage: undefined,
  });
}
async function startNow(ctx: MutationCtx, context: WorkflowScope) {
  if (!generationReady())
    throw new ConvexError("Book generation is temporarily unavailable.");
  await limiter.limit(ctx, "science", { key: context.actorId, throws: true });
  await start(ctx, context);
}
export const create = mutation({
  args: {
    request: v.string(),
    age: v.number(),
    language: v.string(),
    style: v.string(),
    workspaceId: v.optional(bookScope.workspaceId),
  },
  handler: async (ctx, a): Promise<Id<"books">> => {
    const personal = await ensureWorkspace(ctx);
    const { workspaceId, actorId } = await requireWorkspace(
      ctx,
      a.workspaceId ?? personal.workspaceId,
    );
    const checked = orderSchema.safeParse({ ...a, pages: bookPages });
    if (!checked.success)
      throw new ConvexError("Check your question, age and drawing style.");
    const order = checked.data;
    const billed = billingEnabled();
    const now = Date.now();
    const bookId = await ctx.db.insert("books", {
      world: "science",
      workspaceId,
      createdBy: actorId,
      updatedBy: actorId,
      title: order.request.slice(0, 54),
      userPrompt: order.request,
      ageGroup: order.age,
      language: order.language,
      targetPageCount: order.pages,
      artStylePreset: order.style,
      aspectRatio: "portrait",
      keepNarration: false,
      reviewStoryboard: false,
      // The team starts after the payment.
      status: billed ? "draft" : "writing",
      ...(billed
        ? { edition: "unpaid" as const }
        : {
            edition: sciencePlan,
            redraws: offers[sciencePlan].redraws,
          }),
      createdAt: now,
      updatedAt: now,
      totalCostMicros: 0,
      revision: 0,
      sheetVersion: 0,
    });
    if (!billed) await startNow(ctx, { workspaceId, actorId, bookId });
    return bookId;
  },
});
const refusal =
  "We can’t make a children’s book about this. Try another question.";
// Everything that is saved stays. A new run does only the missing work.
export const retry = mutation({
  args: {
    bookId: bookScope.bookId,
    // Another question for a paid book that we refused to write.
    request: v.optional(v.string()),
  },
  handler: async (ctx, { bookId, request }): Promise<void> => {
    const { book, workspaceId, actorId } = await requireEdit(
      ctx,
      bookId,
      "science",
    );
    if (book.status !== "failed" || book.activeWorkflowId)
      throw new ConvexError(
        "This book changed. Reload to see its latest status.",
      );
    const refused = book.errorMessage === refusal;
    if (refused !== (request !== undefined))
      throw new ConvexError(
        "This book changed. Reload to see its latest status.",
      );
    if (refused) {
      const checked = orderSchema.shape.request.safeParse(request);
      if (!checked.success)
        throw new ConvexError("Check your question, age and drawing style.");
      await ctx.db.patch("books", bookId, {
        userPrompt: checked.data,
        title: checked.data.slice(0, 54),
      });
    }
    await startNow(ctx, { workspaceId, actorId, bookId });
  },
});

export const notesOf = (ctx: QueryCtx, bookId: Id<"books">, name: string) =>
  ctx.db
    .query("scienceNotes")
    .withIndex("by_bookId_name", (q) => q.eq("bookId", bookId).eq("name", name))
    .unique();
export const picturesOf = (ctx: QueryCtx, bookId: Id<"books">) =>
  ctx.db
    .query("sciencePictures")
    .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
    .take(400);
export const pagesOf = (ctx: QueryCtx, bookId: Id<"books">) =>
  ctx.db
    .query("sciencePages")
    .withIndex("by_bookId_page", (q) => q.eq("bookId", bookId))
    .take(20);
// What a parent can look at before the child reads the book.
async function checksOf(
  ctx: QueryCtx,
  bookId: Id<"books">,
  painted: Doc<"sciencePictures">[],
) {
  const check = (await notesOf(ctx, bookId, "check"))?.value;
  if (!check) return [];
  const text = (await notesOf(ctx, bookId, "text"))?.value ?? check.book;
  const seen: string[] = (await notesOf(ctx, bookId, "seen"))?.value ?? [];
  const pages = await pagesOf(ctx, bookId);
  return openPoints(check, text, painted, pages).filter(
    (point) => !seen.includes(checkId(point)),
  );
}
export const get = query({
  args: { bookId: v.string() },
  handler: async (ctx, a) => {
    const bookId = ctx.db.normalizeId("books", a.bookId);
    const current = bookId && (await bookAccess(ctx, bookId));
    if (!current || worldOf(current.book) !== "science") return null;
    const { book } = current;
    const events = await ctx.db
      .query("usageEvents")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .take(400);
    const stages = new Set(events.map((e) => e.stage));
    const painted = await picturesOf(ctx, bookId);
    const planned: string[] =
      (await notesOf(ctx, bookId, "pictures"))?.value ?? [];
    const waiting = await ctx.db
      .query("pictures")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .take(50);
    const exports = await ctx.db
      .query("bookExports")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .order("desc")
      .take(10);
    const pdf = exports.find((e) => e.status === "ready");
    const pending = book.pendingOrder
      ? await ctx.db.get("orders", book.pendingOrder)
      : null;
    return {
      book: {
        _id: book._id,
        title: book.title,
        request: book.userPrompt,
        age: book.ageGroup,
        status: book.status,
        failedStatus: book.failedStatus,
        errorMessage: book.errorMessage,
        // It costs nothing to ask another question.
        refused: book.errorMessage === refusal,
        coverKey: book.coverKey,
        // The parent asked for a new picture of a finished book.
        changing: !!book.pendingRedraw,
        language: book.language,
        style: book.artStylePreset,
      },
      written: writingSteps.filter((name) => stages.has(name)),
      pictures: {
        planned: planned.length,
        painted: planned.filter((id) =>
          best(painted.filter((p) => p.picture === id)),
        ).length,
      },
      pages: (await pagesOf(ctx, bookId)).map(({ page, key, labels }) => ({
        page,
        key,
        labels,
      })),
      checks:
        book.status === "ready" ? await checksOf(ctx, bookId, painted) : [],
      pdfKey: pdf?.pdfKey,
      // The last changes are not in the PDF yet.
      pdfIsOld: !!pdf && pdf.revision !== book.revision,
      canEdit: await canEdit(ctx, current, book),
      pendingPlan: pending?.plan,
      // Any member can pay. Only the buyer can return to an open checkout.
      buyer: pending?.actorId === current.actorId,
      canCancelCheckout:
        pending?.actorId === current.actorId || current.role === "owner",
      library: summary(current),
      // Every open picture is waiting for the image service.
      inLine:
        waiting.length > 0 && waiting.every((p) => p.refused || !p.startedAt),
    };
  },
});

// The rest is for the workflow. An old run must never change the book.
export const run = { ...workflowScope, workflowId: vWorkflowId };
export const job = { ...run, operation: v.string() };
const paid = { ...job, usage: v.object(usage) };
type Run = WorkflowScope & { workflowId: string };
export async function open(ctx: QueryCtx, a: Run) {
  const book = owned(await ctx.db.get("books", a.bookId), a.workspaceId);
  if (book.activeWorkflowId !== a.workflowId || book.status === "deleting")
    throw Error("Inactive workflow");
  return book;
}
const authored = (a: WorkflowScope) => ({
  bookId: a.bookId,
  workspaceId: a.workspaceId,
  createdBy: a.actorId,
});
export const desk = internalQuery({
  args: job,
  handler: async (ctx, a) => {
    const book = await open(ctx, a);
    if (await savedOperation(ctx, a)) return null;
    const notes = await ctx.db
      .query("scienceNotes")
      .withIndex("by_bookId", (q) => q.eq("bookId", a.bookId))
      .take(20);
    return {
      order: orderSchema.parse({
        request: book.userPrompt,
        age: book.ageGroup,
        language: book.language,
        pages: book.targetPageCount,
        style: book.artStylePreset,
      }),
      notes: Object.fromEntries(notes.map((n) => [n.name, n.value])),
      pictures: await picturesOf(ctx, a.bookId),
      pages: await pagesOf(ctx, a.bookId),
    };
  },
});
export async function saveNote(
  ctx: MutationCtx,
  a: WorkflowScope,
  name: string,
  value: unknown,
) {
  const old = await notesOf(ctx, a.bookId, name);
  if (old) await ctx.db.patch("scienceNotes", old._id, { value });
  else await ctx.db.insert("scienceNotes", { ...authored(a), name, value });
}
export const saveWriting = internalMutation({
  args: {
    ...paid,
    name: v.string(),
    value: v.any(),
    title: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const book = await open(ctx, a);
    if (await savedOperation(ctx, a)) return;
    await charge(ctx, book, { ...a, stage: a.name });
    await saveNote(ctx, a, a.name, a.value);
    if (a.title) await ctx.db.patch("books", book._id, { title: a.title });
  },
});
export const beginPainting = internalMutation({
  args: { ...run, pictures: v.array(v.string()) },
  handler: async (ctx, a) => {
    const book = await open(ctx, a);
    await saveNote(ctx, a, "pictures", a.pictures);
    await ctx.db.patch("books", book._id, {
      status: "painting",
      updatedAt: Date.now(),
    });
  },
});
export const savePicture = internalMutation({
  args: {
    ...paid,
    picture: v.string(),
    round: v.number(),
    key: v.string(),
    asked: v.optional(v.boolean()),
  },
  handler: async (ctx, a) => {
    const book = await open(ctx, a);
    if (await savedOperation(ctx, a)) return;
    await charge(ctx, book, { ...a, stage: "picture" });
    const { workflowId, picture, round, key } = a;
    await ctx.db.insert("sciencePictures", {
      ...authored(a),
      workflowId,
      picture,
      round,
      key,
      picked: a.asked ? Date.now() : undefined,
    });
  },
});
export async function pictureOf(
  ctx: QueryCtx,
  a: WorkflowScope,
  id: Id<"sciencePictures">,
) {
  const picture = owned(await ctx.db.get("sciencePictures", id), a.workspaceId);
  if (picture.bookId !== a.bookId) throw Error("Wrong book");
  return picture;
}
export const saveReview = internalMutation({
  args: {
    ...paid,
    pictureId: v.id("sciencePictures"),
    faults: v.array(fault),
    corrections: v.array(v.string()),
  },
  handler: async (ctx, a) => {
    const book = await open(ctx, a);
    if (await savedOperation(ctx, a)) return;
    await charge(ctx, book, { ...a, stage: "pictureCheck" });
    const { picture } = await pictureOf(ctx, a, a.pictureId);
    await ctx.db.patch("sciencePictures", a.pictureId, {
      faults: a.faults,
      corrections: a.corrections,
    });
    if (picture !== "cover") return;
    const covers = (await picturesOf(ctx, a.bookId)).filter(
      (p) => p.picture === picture,
    );
    await ctx.db.patch("books", book._id, { coverKey: best(covers)?.key });
  },
});
export const savePage = internalMutation({
  args: {
    ...paid,
    page: v.number(),
    key: v.string(),
    labels: v.array(label),
    problems: v.array(v.string()),
    sources: v.array(v.id("sciencePictures")),
  },
  handler: async (ctx, a) => {
    const book = await open(ctx, a);
    if (await savedOperation(ctx, a)) return;
    await charge(ctx, book, { ...a, stage: "page" });
    const { page, key, labels, problems, sources } = a;
    const [source] = sources;
    // Another picture can repair a painted page, so remember what was wrong.
    if (source && sources.length === 1) {
      const { faults = [], corrections = [] } = await pictureOf(ctx, a, source);
      await ctx.db.patch("sciencePictures", source, {
        faults: [
          ...faults,
          ...problems.map((text) => ({ text, weight: weights.science })),
        ],
        corrections: [...corrections, ...problems],
      });
    }
    const old = (await pagesOf(ctx, a.bookId)).find((p) => p.page === page);
    // A parent can prefer a picture that the last reader likes less.
    const chosen = await Promise.all(
      sources.map((id) => pictureOf(ctx, a, id)),
    );
    const picked = chosen.some((p) => p.picked);
    if (!old)
      await ctx.db.insert("sciencePages", {
        ...authored(a),
        page,
        key,
        labels,
        problems,
        sources,
      });
    else if (picked || problems.length <= old.problems.length)
      await ctx.db.patch("sciencePages", old._id, {
        key,
        labels,
        problems,
        sources,
      });
  },
});
export const beginPdf = internalMutation({
  args: run,
  handler: async (ctx, a) => {
    const book = await open(ctx, a);
    const pages = await pagesOf(ctx, a.bookId);
    if (!book.coverKey || pages.length !== book.targetPageCount)
      throw Error("Final artwork required");
    const latest = await ctx.db
      .query("bookExports")
      .withIndex("by_bookId", (q) => q.eq("bookId", a.bookId))
      .order("desc")
      .first();
    const now = Date.now();
    await ctx.db.patch("books", book._id, {
      status: "exporting_pdf",
      updatedAt: now,
    });
    const versionNumber = (latest?.versionNumber ?? 0) + 1;
    const exportId = await ctx.db.insert("bookExports", {
      ...authored(a),
      versionNumber,
      revision: book.revision,
      format: "digital",
      status: "rendering",
      // The cover and the last page with the experiment and the words.
      pageCount: pages.length + 2,
      createdAt: now,
    });
    return { exportId, versionNumber, coverKey: book.coverKey };
  },
});
export const unsuitable = "Unsuitable subject";
export const finish = internalMutation({
  args: {
    context: v.object(workflowScope),
    workflowId: vWorkflowId,
    result: vResultValidator,
  },
  handler: async (ctx, { context, workflowId, result }) => {
    const book: Doc<"books"> | null = await ctx.db.get("books", context.bookId);
    if (book?.activeWorkflowId !== workflowId || book.status === "deleting")
      return;
    const done = { activeWorkflowId: undefined, updatedAt: Date.now() };
    if (result.kind === "success") {
      await ctx.db.patch("books", book._id, { ...done, status: "ready" });
      await queueReadyEmail(ctx, book);
    } else {
      console.error("Science book failed", {
        bookId: book._id,
        workflowId,
        status: book.status,
        result: result.kind,
      });
      await ctx.db.patch("books", book._id, {
        ...done,
        status: "failed",
        failedStatus: book.status,
        errorMessage:
          result.kind === "failed" && result.error.includes(unsuitable)
            ? refusal
            : "We couldn’t finish this step. Your progress is saved. Try again.",
      });
      const latest = await ctx.db
        .query("bookExports")
        .withIndex("by_bookId", (q) => q.eq("bookId", book._id))
        .order("desc")
        .first();
      if (latest?.status === "rendering")
        await ctx.db.patch("bookExports", latest._id, { status: "failed" });
    }
    await workflow.cleanup(ctx, workflowId);
  },
});
