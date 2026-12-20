import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import {
  bibleSchema,
  briefSchema,
  characterSchema,
  pageSchema,
  storyboardSchema,
} from "@embota/story-engine";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  internalQuery,
  type MutationCtx,
  mutation,
  query,
} from "./_generated/server";
import { load, owned, requireUserId } from "./access";
import { finishing, workflow } from "./jobs";
import { brief, format, owner, scene, tier } from "./schema";

const limiter = new RateLimiter(components.rateLimiter, {
  generate: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
});
export async function limit(ctx: MutationCtx, userId: string) {
  await limiter.limit(ctx, "generate", { key: userId, throws: true });
}
const id = { bookId: v.id("books") };
export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const userId = await requireUserId(ctx);
    const result = await ctx.db
      .query("books")
      .withIndex("by_userId_updatedAt", (q) => q.eq("userId", userId))
      .order("desc")
      .paginate(paginationOpts);
    return {
      ...result,
      page: result.page.map(
        ({
          _id,
          title,
          status,
          coverKey,
          targetPageCount,
          language,
          totalCostMicros,
        }) => ({
          _id,
          title,
          status,
          coverKey,
          targetPageCount,
          language,
          totalCostMicros,
        }),
      ),
    };
  },
});
export const get = query({
  args: { bookId: v.string() },
  handler: async (ctx, a) => {
    const userId = await requireUserId(ctx);
    const bookId = ctx.db.normalizeId("books", a.bookId);
    if (!bookId || (await ctx.db.get("books", bookId))?.userId !== userId)
      return null;
    return load(ctx, { bookId, userId });
  },
});
export const history = query({
  args: { pageId: v.id("pages"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, a) => {
    const userId = await requireUserId(ctx);
    const page = owned(await ctx.db.get("pages", a.pageId), userId);
    owned(await ctx.db.get("books", page.bookId), userId);
    const versions = await ctx.db
      .query("pageVersions")
      .withIndex("by_pageId", (q) => q.eq("pageId", a.pageId))
      .order("desc")
      .paginate(a.paginationOpts);
    for (const version of versions.page)
      if (owned(version, userId).bookId !== page.bookId)
        throw Error("Wrong book");
    return versions;
  },
});
export const check = internalQuery({
  args: owner,
  handler: async (ctx, a) =>
    owned(await ctx.db.get("books", a.bookId), a.userId),
});
export const create = mutation({
  args: { ...brief, reviewStoryboard: v.boolean(), finishing },
  handler: async (ctx, a): Promise<Id<"books">> => {
    const userId = await requireUserId(ctx);
    await limit(ctx, userId);
    const spec = briefSchema.parse(a);
    const now = Date.now();
    const bookId = await ctx.db.insert("books", {
      ...spec,
      userId,
      title: spec.userPrompt.slice(0, 54),
      narration: spec.keepNarration ? spec.userPrompt : undefined,
      reviewStoryboard: a.reviewStoryboard,
      status: "generating_bible",
      createdAt: now,
      updatedAt: now,
      totalCostMicros: 0,
      revision: 0,
      sheetVersion: 0,
    });
    const context = { userId, bookId };
    const activeWorkflowId = await workflow.start(
      ctx,
      internal.jobs.createBookWorkflow,
      {
        ...context,
        keepNarration: a.keepNarration,
        finishing: a.finishing,
        reviewStoryboard: a.reviewStoryboard,
      },
      { context, onComplete: internal.jobs.finish, startAsync: true },
    );
    await ctx.db.patch("books", bookId, { activeWorkflowId });
    return bookId;
  },
});
export const characters = mutation({
  args: {
    ...id,
    approve: v.boolean(),
    descriptions: v.array(
      v.object({ slug: v.string(), description: v.string() }),
    ),
  },
  handler: async (ctx, a) => {
    const userId = await requireUserId(ctx);
    const { book, characters } = await load(ctx, { userId, bookId: a.bookId });
    if (book.status !== "awaiting_character_approval" || !book.activeWorkflowId)
      throw new ConvexError("Character review is closed.");
    if (a.approve && characters.some((c) => !c.sheetImageKey))
      throw new ConvexError("Regenerate the sheet after adding a photo.");
    if (!a.approve) await limit(ctx, userId);
    for (const c of characters) {
      const description = characterSchema.shape.description.parse(
        a.descriptions.find((d) => d.slug === c.slug)?.description,
      );
      if (a.approve && c.description !== description)
        throw new ConvexError(
          "Regenerate the sheet after changing descriptions.",
        );
      await ctx.db.patch("characters", c._id, {
        description,
        approved: a.approve,
        updatedAt: Date.now(),
      });
    }
    await ctx.db.patch("books", book._id, {
      status: a.approve ? "generating_storyboard" : "generating_bible",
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
  args: { ...id, pages: v.array(update), revision: v.number() },
  handler: async (ctx, a) => {
    const userId = await requireUserId(ctx);
    const { book, characters, pages } = await load(ctx, {
      bookId: a.bookId,
      userId,
    });
    if (
      !["awaiting_storyboard_approval", "ready", "reviewing_drafts"].includes(
        book.status,
      ) ||
      a.revision !== book.revision
    )
      throw new ConvexError("Book changed. Reload before editing.");
    const bible = bibleSchema.parse({ ...book, characters });
    const checked = storyboardSchema(bible, book.targetPageCount).parse(a);
    if (new Set(a.pages.map((p) => p.id)).size !== pages.length)
      throw Error("Duplicate pages");
    let changed = false;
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
    if (!changed) return book.revision;
    await ctx.db.patch("books", book._id, {
      updatedAt: Date.now(),
      revision: book.revision + 1,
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
    const userId = await requireUserId(ctx);
    const book = owned(await ctx.db.get("books", a.bookId), userId);
    const board = a.stage === "storyboard";
    if (
      !book.activeWorkflowId ||
      book.status !==
        (board ? "awaiting_storyboard_approval" : "reviewing_drafts")
    )
      throw Error("Invalid review");
    await ctx.db.patch("books", book._id, {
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
    const userId = await requireUserId(ctx);
    const { book, pages } = await load(ctx, { bookId: a.bookId, userId });
    const version = owned(
      await ctx.db.get("pageVersions", a.versionId),
      userId,
    );
    if (
      book.status !== "ready" ||
      version.bookId !== a.bookId ||
      !pages.some((p) => p._id === version.pageId)
    )
      throw Error("Invalid version");
    await ctx.db.patch("pages", version.pageId, {
      activeVersionId: a.versionId,
      status: version.qaPassed === false ? "qa_flagged" : "ready",
      updatedAt: Date.now(),
    });
    await ctx.db.patch("books", book._id, {
      revision: book.revision + 1,
      updatedAt: Date.now(),
    });
  },
});
const action = v.union(
  v.object({
    kind: v.literal("edit"),
    pageId: v.id("pages"),
    instruction: v.string(),
  }),
  v.object({ kind: v.literal("regenerate"), pageId: v.id("pages"), tier }),
  v.object({ kind: v.literal("export"), format }),
  v.object({ kind: v.literal("retry") }),
  v.object({ kind: v.literal("cover") }),
);
export const run = mutation({
  args: { ...id, action },
  handler: async (ctx, { bookId, action }): Promise<void> => {
    const userId = await requireUserId(ctx);
    const context = { userId, bookId };
    const { book, pages } = await load(ctx, context);
    await limit(ctx, userId);
    if (action.kind === "retry") {
      if (book.status !== "failed" || !book.activeWorkflowId)
        throw Error("Nothing to retry");
      const steps = await workflow.listSteps(ctx, book.activeWorkflowId, {
        order: "asc",
        paginationOpts: { numItems: 256, cursor: null },
      });
      const failure = steps.page.find((s) => s.runResult?.kind === "failed");
      await ctx.db.patch("books", bookId, {
        status: "generating_finals",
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
    const opts = {
      context,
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
            context,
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
                { ...context, tier: action.tier, pageId: action.pageId },
                opts,
              )
            : await workflow.start(
                ctx,
                internal.jobs.editPageWorkflow,
                {
                  ...context,
                  pageId: action.pageId,
                  instruction: characterSchema.shape.description.parse(
                    action.instruction,
                  ),
                },
                opts,
              );
    await ctx.db.patch("books", bookId, {
      status: action.kind === "export" ? "exporting_pdf" : "generating_finals",
      activeWorkflowId,
      updatedAt: Date.now(),
    });
  },
});
