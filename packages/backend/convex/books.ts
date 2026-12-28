import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import {
  bibleSchema,
  briefSchema,
  characterSchema,
  pageSchema,
  storyboardSchema,
  vignetteSchema,
} from "@embota/world-stories";
import { worldOf } from "@embota/worlds";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, type Infer, v } from "convex/values";
import type { z } from "zod";
import { canPrint, canUseDrafts, offers } from "../catalog";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalQuery,
  type MutationCtx,
  mutation,
  query,
} from "./_generated/server";
import { checkPageLimit, deletionBlock, load, owned } from "./access";
import { billingEnabled, requireFit } from "./billing";
import { failedSteps, finishing, workflow } from "./jobs";
import { packBalance, reserveRedraw } from "./redraws";
import { brief, editors, format, scene, tier, world } from "./schema";

import {
  actor,
  bookAccess,
  canDelete,
  canEdit,
  controls,
  ensureWorkspace,
  requireBook,
  requireEdit,
  requireWorkspace,
  summary,
  teams,
  workspaceAccess,
  workspaceArg,
} from "./workspaces";

const limiter = new RateLimiter(components.rateLimiter, {
  generate: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
});
export async function limit(ctx: MutationCtx, userId: string) {
  await limiter.limit(ctx, "generate", { key: userId, throws: true });
}
const id = { bookId: v.id("books") };
const changed = "This book changed. Reload to see its latest status.";
// Convex hides ordinary errors in production. Explain invalid input to the author.
function valid<T>(schema: z.ZodType<T>, value: unknown, message: string) {
  const result = schema.safeParse(value);
  if (!result.success) throw new ConvexError(message);
  return result.data;
}
const briefError = "Check your story, page count and book settings.";
export const list = query({
  args: {
    ...workspaceArg,
    // Only the books of this world. All books if it is not set.
    world: v.optional(world),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, { workspaceId, world, paginationOpts }) => {
    const current = await workspaceAccess(ctx, workspaceId);
    if (!current) return { page: [], isDone: true, continueCursor: "" };
    const result = await ctx.db
      .query("books")
      .withIndex("by_workspaceId_updatedAt", (q) =>
        q.eq("workspaceId", workspaceId),
      )
      .order("desc")
      .filter((q) => {
        const saved = q.field("world");
        // A book without a saved world is a story.
        return world === "stories"
          ? q.or(q.eq(saved, undefined), q.eq(saved, world))
          : world
            ? q.eq(saved, world)
            : true;
      })
      .paginate(paginationOpts);
    const page = await Promise.all(
      result.page.map(async (book) => ({
        book,
        canEdit: await canEdit(ctx, current, book),
        canDelete: await canDelete(ctx, current, book),
      })),
    );
    return {
      ...result,
      page: page.map(({ book, canEdit, canDelete }) => {
        const {
          _id,
          createdBy,
          title,
          status,
          pendingOrder,
          activity,
          edition,
          pendingRedraw,
          narration,
          styleSheet,
          coverKey,
          targetPageCount,
          language,
          totalCostMicros,
          authorOnly,
        } = book;
        return {
          _id,
          world: worldOf(book),
          canEdit,
          canMove:
            createdBy === current.actorId &&
            status === "ready" &&
            !pendingOrder &&
            (current.personal || !!authorOnly),
          canDelete: canDelete && !deletionBlock({ status, pendingOrder }),
          title,
          status,
          activity,
          edition,
          pendingRedraw,
          hasNarration: !!narration,
          hasDesign: !!styleSheet,
          coverKey,
          targetPageCount,
          language,
          totalCostMicros,
        };
      }),
    };
  },
});
// The studio reloads a book after every change. Leave out the long image prompts.
function publicVersion(
  {
    promptUsed: _prompt,
    referenceKeys: _references,
    ...version
  }: Doc<"pageVersions">,
  hideIssues = false,
) {
  return hideIssues
    ? { ...version, qaIssues: [], qaSkipped: undefined }
    : version;
}
export const get = query({
  args: { bookId: v.string() },
  handler: async (ctx, a) => {
    const bookId = ctx.db.normalizeId("books", a.bookId);
    const current = bookId && (await bookAccess(ctx, bookId));
    if (!current) return null;
    const { workspaceId } = current;
    const story = await load(ctx, { bookId, workspaceId });
    const {
      leftovers: _leftovers,
      copyingFrom: _copyingFrom,
      ...book
    } = story.book;
    const pending = story.book.pendingOrder
      ? await ctx.db.get("orders", story.book.pendingOrder)
      : null;
    const pictures = await ctx.db
      .query("pictures")
      .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
      .take(50);
    const translations = (
      await ctx.db
        .query("books")
        .withIndex("by_sourceBookId", (q) => q.eq("sourceBookId", bookId))
        .order("desc")
        .take(20)
    )
      .filter(
        (item) =>
          item.workspaceId === workspaceId && item.status !== "deleting",
      )
      .map(({ _id, title, language, status }) => ({
        _id,
        title,
        language,
        status,
      }));
    const translatedIds = new Set(translations.map((item) => item._id));
    const translatedOrders = (
      await ctx.db
        .query("orders")
        .withIndex("by_book", (q) => q.eq("bookId", bookId))
        .order("desc")
        .take(20)
    ).flatMap((order) =>
      order.plan === "language" &&
      order.status === "paid" &&
      order.translatedBookId &&
      translatedIds.has(order.translatedBookId)
        ? [{ orderId: order._id, bookId: order.translatedBookId }]
        : [],
    );
    const source = book.sourceBookId
      ? await ctx.db.get("books", book.sourceBookId)
      : null;
    const sourceBook =
      source &&
      source.workspaceId === workspaceId &&
      source.status !== "deleting"
        ? { _id: source._id, title: source.title, language: source.language }
        : null;
    return {
      ...story,
      book: book.edition === "mini" ? { ...book, coverIssues: [] } : book,
      canEdit: await canEdit(ctx, current, book),
      canChooseEditors:
        !!book.authorOnly && (await controls(ctx, current, book)),
      library: summary(current),
      // Every open picture is waiting for the image service.
      inLine:
        pictures.length > 0 && pictures.every((p) => p.refused || !p.startedAt),
      pages: story.pages.map((page) => ({
        ...page,
        version:
          page.version &&
          publicVersion(page.version, story.book.edition === "mini"),
      })),
      packBalance: await packBalance(ctx, current.actorId),
      pendingPlan: pending?.plan,
      pendingTargetLanguage: pending?.targetLanguage,
      translations,
      translatedOrders,
      sourceBook,
      // Any member can pay. Only the buyer can return to an open checkout.
      buyer: pending?.actorId === current.actorId,
      canCancelCheckout:
        pending?.actorId === current.actorId || current.role === "owner",
      creator: story.book.createdBy === current.actorId,
    };
  },
});
export const history = query({
  args: { pageId: v.id("pages"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, a) => {
    await actor(ctx);
    const page = await ctx.db.get("pages", a.pageId);
    if (!page) throw new ConvexError("Book unavailable.");
    const { workspaceId, book } = await requireBook(ctx, page.bookId);
    owned(page, workspaceId);
    const versions = await ctx.db
      .query("pageVersions")
      .withIndex("by_pageId", (q) => q.eq("pageId", a.pageId))
      .order("desc")
      .paginate(a.paginationOpts);
    for (const version of versions.page)
      if (owned(version, workspaceId).bookId !== page.bookId)
        throw Error("Wrong book");
    return {
      ...versions,
      page: versions.page.map((item) =>
        publicVersion(item, book.edition === "mini"),
      ),
    };
  },
});
export const setEditors = mutation({
  args: { ...id, editors },
  handler: async (ctx, { bookId, editors }) => {
    const found = await requireBook(ctx, bookId);
    const { book, actorId, slug } = found;
    if (!book.authorOnly || !(await controls(ctx, found, book)))
      throw new ConvexError("Only the author can choose who edits this book.");
    if (editors === "everyone") {
      await ctx.db.patch("books", bookId, { editors });
      return;
    }
    const people = [...new Set(editors)].filter(
      (userId) => userId !== book.createdBy && userId !== actorId,
    );
    if (people.length > 100) throw new ConvexError("Choose fewer people.");
    for (const userId of people)
      if (!(await teams.getTeamBySlug(ctx, userId, slug)))
        throw new ConvexError("Choose people who belong to this library.");
    await ctx.db.patch("books", bookId, {
      editors: people.length ? people : undefined,
    });
  },
});
export const check = internalQuery({
  args: id,
  handler: async (ctx, { bookId }) => (await requireBook(ctx, bookId)).book,
});
export const create = mutation({
  args: {
    ...brief,
    mini: v.optional(v.boolean()),
    reviewStoryboard: v.boolean(),
    finishing,
    workspaceId: v.optional(v.id("workspaceAccounts")),
  },
  handler: async (ctx, a): Promise<Id<"books">> => {
    const personal = await ensureWorkspace(ctx);
    const { workspaceId, actorId } = await requireWorkspace(
      ctx,
      a.workspaceId ?? personal.workspaceId,
    );
    await limit(ctx, actorId);
    if (
      a.mini &&
      (!billingEnabled() ||
        a.workspaceId ||
        a.keepNarration ||
        a.targetPageCount !== offers.mini.pages)
    )
      throw new ConvexError("Invalid Mini book.");
    const spec = valid(briefSchema, a, briefError);
    const now = Date.now();
    const billed = billingEnabled();
    if (!billed) requireFit(spec);
    const bookId = await ctx.db.insert("books", {
      ...spec,
      workspaceId,
      createdBy: actorId,
      updatedBy: actorId,
      title: spec.userPrompt.slice(0, 54),
      narration: spec.keepNarration ? spec.userPrompt : undefined,
      miniDraft: a.mini || undefined,
      reviewStoryboard: a.mini ? false : a.reviewStoryboard,
      status: billed ? "draft" : "generating_bible",
      edition: billed ? "unpaid" : undefined,
      createdAt: now,
      updatedAt: now,
      totalCostMicros: 0,
      revision: 0,
      sheetVersion: 0,
    });
    if (billed) return bookId;
    const context = { workspaceId, actorId, bookId };
    const activeWorkflowId = await workflow.start(
      ctx,
      internal.jobs.createBookWorkflow,
      {
        ...context,
        keepNarration: a.keepNarration,
        finishing: a.finishing,
        reviewStoryboard: a.reviewStoryboard,
        queued: true,
      },
      { context, onComplete: internal.jobs.finish, startAsync: true },
    );
    await ctx.db.patch("books", bookId, { activeWorkflowId });
    return bookId;
  },
});
export const saveDraft = mutation({
  args: {
    ...id,
    revision: v.number(),
    ...brief,
    title: v.string(),
    pagePlan: v.array(v.object({ caption: v.string(), scene: v.string() })),
  },
  handler: async (ctx, a) => {
    const { actorId, book } = await requireEdit(ctx, a.bookId);
    if (
      book.miniDraft ||
      book.status !== "draft" ||
      book.edition !== "unpaid" ||
      book.pendingOrder ||
      book.revision !== a.revision
    )
      throw new ConvexError(
        "This draft has changed or checkout has started. Reopen the book before editing.",
      );
    const spec = valid(briefSchema, a, briefError);
    const draftTitle = a.title.trim();
    if (
      draftTitle.length > 140 ||
      a.pagePlan.length !== spec.targetPageCount ||
      a.pagePlan.some((p) => p.caption.length > 180 || p.scene.length > 1000)
    )
      throw new ConvexError("Check your title, page count and captions.");
    await ctx.db.patch("books", book._id, {
      ...spec,
      draftTitle: draftTitle || undefined,
      title: draftTitle || spec.userPrompt.slice(0, 54),
      narration: spec.keepNarration ? spec.userPrompt : undefined,
      pagePlan: a.pagePlan,
      updatedBy: actorId,
      updatedAt: Date.now(),
      revision: a.revision + 1,
    });
    return a.revision + 1;
  },
});
// Check one character's edited design and report whether it changed.
function editDesign(
  c: Doc<"characters">,
  input?: { description: string; artNote?: string },
) {
  const description = valid(
    characterSchema.shape.description,
    input?.description,
    "Describe each character in 1 to 1,000 characters.",
  );
  const artNote =
    input?.artNote === undefined
      ? c.artNote
      : input.artNote.trim() || undefined;
  if (artNote && artNote.length > 500)
    throw new ConvexError("Shorten the design note to 500 characters.");
  return {
    design: { description, artNote },
    edited: c.description !== description || c.artNote !== artNote,
  };
}
export const characters = mutation({
  args: {
    ...id,
    approve: v.boolean(),
    descriptions: v.array(
      v.object({
        slug: v.string(),
        description: v.string(),
        artNote: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, a) => {
    const { workspaceId, actorId } = await requireEdit(ctx, a.bookId);
    const { book, characters } = await load(ctx, {
      workspaceId,
      bookId: a.bookId,
    });
    if (book.status !== "awaiting_character_approval" || !book.activeWorkflowId)
      throw new ConvexError("Character review is closed.");
    if (a.approve && characters.some((c) => !c.sheetImageKey))
      throw new ConvexError("Regenerate the sheet after adding a photo.");
    if (book.pendingOrder) throw new ConvexError("Complete checkout first.");
    if (!a.approve) {
      await limit(ctx, actorId);
      await reserveRedraw(ctx, book, actorId);
    }
    // Adding a photo clears the character's sheet.
    let changed = characters.some((c) => !c.sheetImageKey);
    for (const c of characters) {
      const input = a.descriptions.find((d) => d.slug === c.slug);
      const { design, edited } = editDesign(c, input);
      changed ||= edited;
      if (a.approve && edited)
        throw new ConvexError(
          "Regenerate the sheet after changing descriptions.",
        );
      await ctx.db.patch("characters", c._id, {
        ...design,
        approved: a.approve,
        updatedAt: Date.now(),
      });
    }
    await ctx.db.patch("books", book._id, {
      updatedBy: actorId,
      status: a.approve ? "generating_storyboard" : "generating_bible",
      ...(a.approve ? {} : { sheetNeedsUpdate: changed || undefined }),
    });
    await workflow.sendEvent(ctx, {
      name: "characters",
      workflowId: book.activeWorkflowId,
      value: a.approve,
    });
  },
});
const update = v.object({ ...scene, id: v.id("pages") });
export const savePages = mutation({
  args: {
    ...id,
    pages: v.array(update),
    revision: v.number(),
    artNotes: v.optional(
      v.array(v.object({ slug: v.string(), note: v.string() })),
    ),
  },
  handler: async (ctx, a) => {
    const { workspaceId, actorId } = await requireEdit(ctx, a.bookId);
    const { book, characters, pages } = await load(ctx, {
      bookId: a.bookId,
      workspaceId,
    });
    if (
      book.pendingOrder ||
      ![
        "plan_ready",
        "preview_ready",
        "awaiting_storyboard_approval",
        "ready",
        "reviewing_drafts",
      ].includes(book.status) ||
      a.revision !== book.revision
    )
      throw new ConvexError("Book changed. Reload before editing.");
    checkPageLimit(book, a.pages.length);
    const bible = bibleSchema.parse({ ...book, characters });
    const checked = valid(
      storyboardSchema(bible, book.targetPageCount),
      a,
      "Add illustration notes to every panel, then check the text and speakers.",
    );
    if (new Set(a.pages.map((p) => p.id)).size !== pages.length)
      throw Error("Duplicate pages");
    let changed = false;
    let designChanged = false;
    if (a.artNotes) {
      if (
        book.edition !== "preview" ||
        !["plan_ready", "preview_ready"].includes(book.status) ||
        a.artNotes.length !== characters.length ||
        new Set(a.artNotes.map((n) => n.slug)).size !== characters.length
      )
        throw new ConvexError(
          "Character review is closed or the cast changed.",
        );
      for (const { slug, note } of a.artNotes) {
        const c = characters.find((c) => c.slug === slug);
        if (!c || note.length > 500)
          throw new ConvexError("Check character notes.");
        const artNote = note.trim() || undefined;
        if (artNote !== c.artNote) {
          designChanged = true;
          await ctx.db.patch("characters", c._id, {
            artNote,
            updatedAt: Date.now(),
          });
        }
      }
    }
    for (const [index, spec] of checked.pages.entries()) {
      const page = pages.find((p) => p._id === a.pages[index]?.id);
      if (!page) throw Error("Invalid page");
      if (page.activeVersionId && page.layout !== spec.layout)
        throw new ConvexError("Change layouts before rendering.");
      if (JSON.stringify(pageSchema.parse(page)) === JSON.stringify(spec))
        continue;
      changed = true;
      await ctx.db.patch("pages", page._id, {
        ...spec,
        updatedAt: Date.now(),
      });
    }
    if (!changed && !designChanged) return book.revision;
    await ctx.db.patch("books", book._id, {
      updatedBy: actorId,
      updatedAt: Date.now(),
      revision: book.revision + 1,
      errorMessage: undefined,
      ...(designChanged && book.sheetVersion ? { sheetNeedsUpdate: true } : {}),
    });
    return book.revision + 1;
  },
});
export const approve = mutation({
  args: {
    ...id,
    stage: v.union(v.literal("storyboard"), v.literal("finals")),
    drafts: v.boolean(),
  },
  handler: async (ctx, a) => {
    const { actorId, book } = await requireEdit(ctx, a.bookId);
    const board = a.stage === "storyboard";
    if (book.pendingOrder) throw new ConvexError("Complete checkout first.");
    if (board && a.drafts && !canUseDrafts(book.edition))
      throw new ConvexError(
        "Illustrated drafts are unavailable for this plan.",
      );
    if (
      !book.activeWorkflowId ||
      book.status !==
        (board ? "awaiting_storyboard_approval" : "reviewing_drafts")
    )
      throw new ConvexError(changed);
    await ctx.db.patch("books", book._id, {
      updatedBy: actorId,
      status: board && a.drafts ? "generating_drafts" : "generating_finals",
    });
    await workflow.sendEvent(ctx, {
      name: a.stage,
      workflowId: book.activeWorkflowId,
      value: a.drafts,
    });
  },
});
export const selectVersion = mutation({
  args: { ...id, versionId: v.id("pageVersions") },
  handler: async (ctx, a) => {
    const { workspaceId, actorId } = await requireEdit(ctx, a.bookId);
    const { book, pages } = await load(ctx, { bookId: a.bookId, workspaceId });
    const version = owned(
      await ctx.db.get("pageVersions", a.versionId),
      workspaceId,
    );
    if (
      book.status !== "ready" ||
      version.bookId !== a.bookId ||
      !pages.some((p) => p._id === version.pageId)
    )
      throw new ConvexError(changed);
    await ctx.db.patch("pages", version.pageId, {
      activeVersionId: a.versionId,
      status: version.qaPassed === false ? "qa_flagged" : "ready",
      updatedAt: Date.now(),
    });
    await ctx.db.patch("books", book._id, {
      updatedBy: actorId,
      revision: book.revision + 1,
      updatedAt: Date.now(),
    });
  },
});
const pictureChanges = v.union(
  v.object({
    kind: v.literal("sheet"),
    characters: v.array(
      v.object({
        slug: v.string(),
        description: v.string(),
        artNote: v.string(),
        removePhoto: v.boolean(),
      }),
    ),
  }),
  v.object({
    kind: v.literal("cover"),
    title: v.string(),
    imageryPrompt: v.string(),
  }),
  v.object({
    kind: v.literal("page"),
    pageId: v.id("pages"),
    imageryPrompts: v.array(v.string()),
  }),
);
// The retried step reads the saved book again, so it draws the changed picture.
async function changePicture(
  ctx: MutationCtx,
  { book, characters, pages }: Awaited<ReturnType<typeof load>>,
  changes: Infer<typeof pictureChanges>,
) {
  const failed = book.failedPictures?.some((p) =>
    p.kind === "page"
      ? changes.kind === "page" && p.pageId === changes.pageId
      : p.kind === changes.kind,
  );
  if (!failed) throw new ConvexError(changed);
  const updatedAt = Date.now();
  switch (changes.kind) {
    case "sheet": {
      // Adding a photo clears the character's sheet.
      let redesigned = characters.some((c) => !c.sheetImageKey);
      for (const c of characters) {
        const input = changes.characters.find((d) => d.slug === c.slug);
        const { design, edited } = editDesign(c, input);
        const removePhoto = !!input?.removePhoto && !!c.referencePhotoKey;
        redesigned ||= edited || removePhoto;
        await ctx.db.patch("characters", c._id, {
          ...design,
          ...(removePhoto ? { referencePhotoKey: undefined } : {}),
          updatedAt,
        });
      }
      // Keep the rest of an earlier sheet, as in a normal redraw.
      if (redesigned && book.sheetVersion)
        await ctx.db.patch("books", book._id, { sheetNeedsUpdate: true });
      return;
    }
    case "cover": {
      const { title, imageryPrompt } = changes;
      const coverSpec = valid(
        bibleSchema.shape.coverSpec,
        { ...book.coverSpec, title, imageryPrompt },
        "Add a title of up to 140 characters and describe the cover in up to 1,000.",
      );
      await ctx.db.patch("books", book._id, {
        coverSpec,
        title: coverSpec.title,
      });
      return;
    }
    case "page": {
      const page = pages.find((p) => p._id === changes.pageId);
      if (!page || changes.imageryPrompts.length !== page.vignettes.length)
        throw new ConvexError(changed);
      const vignettes = page.vignettes.map((v, i) => ({
        ...v,
        imageryPrompt: valid(
          vignetteSchema.shape.imageryPrompt,
          changes.imageryPrompts[i],
          "Add illustration notes to every panel.",
        ),
      }));
      const edited = vignettes.some(
        (v, i) => v.imageryPrompt !== page.vignettes[i]?.imageryPrompt,
      );
      if (!edited) return;
      await ctx.db.patch("pages", page._id, {
        vignettes,
        // The final picture must not copy a draft of the old scene.
        ...(book.failedStatus === "generating_finals"
          ? { activeVersionId: undefined }
          : {}),
        updatedAt,
      });
    }
  }
}
const action = v.union(
  v.object({
    kind: v.literal("edit"),
    pageId: v.id("pages"),
    instruction: v.string(),
  }),
  v.object({ kind: v.literal("regenerate"), pageId: v.id("pages"), tier }),
  v.object({ kind: v.literal("export"), format }),
  v.object({
    kind: v.literal("retry"),
    changes: v.optional(v.array(pictureChanges)),
  }),
  v.object({ kind: v.literal("cover") }),
);
export const run = mutation({
  args: { ...id, action },
  handler: async (ctx, { bookId, action }): Promise<void> => {
    const { workspaceId, actorId } = await requireEdit(ctx, bookId);
    const context = { workspaceId, actorId, bookId };
    const story = await load(ctx, context);
    const { book, pages } = story;
    await limit(ctx, actorId);
    if (action.kind === "retry") {
      if (book.status !== "failed" || !book.activeWorkflowId)
        throw new ConvexError(changed);
      for (const change of action.changes ?? [])
        await changePicture(ctx, story, change);
      const [failure] = await failedSteps(ctx, book.activeWorkflowId);
      await ctx.db.patch("books", bookId, {
        updatedBy: actorId,
        status:
          book.failedStatus ??
          (book.edition === "preview"
            ? book.sheetVersion && !book.sheetNeedsUpdate
              ? "generating_drafts"
              : "generating_bible"
            : "generating_finals"),
        failedStatus: undefined,
        failedPictures: undefined,
        errorMessage: undefined,
      });
      await workflow.restart(ctx, book.activeWorkflowId, {
        from: failure?.stepNumber,
        startAsync: true,
      });
      return;
    }
    if (book.status !== "ready" || book.activeWorkflowId)
      throw new ConvexError("Wait for the current operation.");
    if (book.pendingOrder)
      throw new ConvexError("Finish or cancel the current checkout first.");
    if (
      action.kind === "export" &&
      action.format === "print" &&
      !canPrint(book.edition)
    )
      throw new ConvexError("The print-shop PDF requires Pro.");
    checkPageLimit(book, pages.length);
    if (action.kind !== "export") await reserveRedraw(ctx, book, actorId);
    const opts = {
      context: { ...context, finished: true },
      onComplete: internal.jobs.finish,
      startAsync: true,
    };
    if ("pageId" in action && !pages.some((p) => p._id === action.pageId))
      throw Error("Wrong page");
    if (
      action.kind === "export" &&
      pages.some((p) => p.version?.tier !== "final")
    )
      throw new ConvexError("Select final artwork first.");
    const activeWorkflowId =
      action.kind === "cover"
        ? await workflow.start(
            ctx,
            internal.jobs.regenerateCoverWorkflow,
            { ...context, queued: true },
            opts,
          )
        : action.kind === "export"
          ? await workflow.start(
              ctx,
              internal.jobs.exportBookPdfWorkflow,
              { ...context, format: action.format },
              opts,
            )
          : action.kind === "regenerate"
            ? await workflow.start(
                ctx,
                internal.jobs.regeneratePageWorkflow,
                {
                  ...context,
                  tier: action.tier,
                  pageId: action.pageId,
                  queued: true,
                },
                opts,
              )
            : await workflow.start(
                ctx,
                internal.jobs.editPageWorkflow,
                {
                  ...context,
                  queued: true,
                  pageId: action.pageId,
                  instruction: valid(
                    characterSchema.shape.description,
                    action.instruction,
                    "Describe the change in 1 to 1,000 characters.",
                  ),
                },
                opts,
              );
    await ctx.db.patch("books", bookId, {
      updatedBy: actorId,
      status: action.kind === "export" ? "exporting_pdf" : "generating_finals",
      errorMessage: undefined,
      activeWorkflowId,
      updatedAt: Date.now(),
    });
  },
});
