import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { vResultValidator, vWorkflowId } from "@convex-dev/workflow";
import {
  applyEdit,
  best,
  type Check,
  checkId,
  editOf,
  editSchema,
  isUsable,
  mainPicture,
  needsScaleNote,
  sourcesFor,
} from "@embota/world-science";
import { worldOf } from "@embota/worlds";
import { ConvexError, v } from "convex/values";
import { generationReady } from "../../stripe";
import { components, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "../_generated/server";
import { workflow } from "../jobs";
import { packBalance, reserveRedraw, settleRedraw } from "../redraws";
import { bookScope, label, workflowScope } from "../schema";
import { bookAccess, requireEdit } from "../workspaces";
import {
  notesOf,
  open,
  pagesOf,
  pictureOf,
  picturesOf,
  run,
  saveNote,
} from "./books";

// The changes of a parent in a finished book.
const limiter = new RateLimiter(components.rateLimiter, {
  scienceEdit: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
});
const id = { bookId: bookScope.bookId };
const changed = "This book changed. Reload to see its latest status.";

async function textOf(ctx: QueryCtx, bookId: Id<"books">) {
  const text = await notesOf(ctx, bookId, "text");
  return text?.value ?? (await notesOf(ctx, bookId, "check"))?.value.book;
}
// A diagram has several painted parts. The page knows them.
const pictureOn = (page: number, sources: Doc<"sciencePictures">[]) =>
  mainPicture(page, sources.length > 1);

// Everything that the editor and the reader of a finished book need.
export const get = query({
  args: id,
  handler: async (ctx, { bookId }) => {
    const current = await bookAccess(ctx, bookId);
    if (!current || worldOf(current.book) !== "science") return null;
    const { book } = current;
    const text = await textOf(ctx, bookId);
    const pages = await pagesOf(ctx, bookId);
    if (!text || !book.coverKey || pages.length !== book.targetPageCount)
      return null;
    const [visuals, look, dossier, research] = await Promise.all(
      ["visuals", "look", "dossier", "research"].map(
        async (name) => (await notesOf(ctx, bookId, name))?.value,
      ),
    );
    const painted = await picturesOf(ctx, bookId);
    const versions = (picture: string, current?: Id<"sciencePictures">) =>
      painted
        .filter((p) => p.picture === picture && isUsable(p))
        .map(({ _id, key }) => ({ _id, key, current: _id === current }))
        .reverse();
    const sources = (factIds: string[]) =>
      sourcesFor({ dossier, research }, factIds);
    const cover = best(painted.filter((p) => p.picture === "cover"));
    return {
      revision: book.revision,
      text: editOf(text),
      look: { paper: look.paper as string, accent: look.accent as string },
      cover: { key: book.coverKey, versions: versions("cover", cover?._id) },
      spreads: pages.map(({ page, key, labels, sources: from }) => {
        const parts = painted.filter((p) => from.includes(p._id));
        const picture = pictureOn(page, parts);
        const shown = parts.find((p) => p.picture === picture);
        return {
          key,
          labels,
          isDiagram: parts.length > 1,
          scaleNote: needsScaleNote(visuals.visuals[page - 1]),
          sources: sources(text.spreads[page - 1].factIds),
          versions: versions(picture, shown?._id),
        };
      }),
      activitySources: sources(text.tryIt.factIds),
      // First the redraws of the book, and then the packs of this person.
      redraws: book.redraws ?? 0,
      packs: await packBalance(ctx, current.actorId),
    };
  },
});

async function finished(ctx: QueryCtx, bookId: Id<"books">) {
  const found = await requireEdit(ctx, bookId, "science");
  const { status, activeWorkflowId } = found.book;
  if (status !== "ready" || activeWorkflowId)
    throw new ConvexError("Wait for the current operation.");
  return found;
}
const words = v.object({ word: v.string(), meaning: v.string() });
export const save = mutation({
  args: {
    ...id,
    revision: v.number(),
    text: v.object({
      title: v.string(),
      spreads: v.array(
        v.object({ heading: v.string(), body: v.string(), aside: v.string() }),
      ),
      words: v.array(words),
      tryIt: v.object({
        title: v.string(),
        need: v.array(v.string()),
        steps: v.array(v.string()),
        why: v.string(),
      }),
    }),
    // Only the pages with changed names.
    names: v.array(v.object({ page: v.number(), labels: v.array(label) })),
  },
  handler: async (ctx, { bookId, revision, text, names }): Promise<void> => {
    const { book, workspaceId, actorId } = await finished(ctx, bookId);
    if (book.revision !== revision) throw new ConvexError(changed);
    const old = await textOf(ctx, bookId);
    const edit = editSchema.safeParse(text);
    if (!edit.success || edit.data.spreads.length !== old.spreads.length)
      throw new ConvexError("Some text is empty or too long. Check each page.");
    const pages = await pagesOf(ctx, bookId);
    for (const { page, labels } of names) {
      const saved = pages.find((p) => p.page === page);
      const next = labels.map((l) => ({ ...l, word: l.word.trim() }));
      const inside = (n: number) => n >= 0 && n <= 1;
      if (
        !saved ||
        next.length > 12 ||
        next.some(
          (l) => !l.word || l.word.length > 52 || !inside(l.x) || !inside(l.y),
        )
      )
        throw new ConvexError("Check the names on the pictures.");
      await ctx.db.patch("sciencePages", saved._id, { labels: next });
    }
    const context = { bookId, workspaceId, actorId };
    await saveNote(ctx, context, "text", applyEdit(old, edit.data));
    await ctx.db.patch("books", bookId, {
      title: edit.data.title,
      revision: revision + 1,
      errorMessage: undefined,
      updatedBy: actorId,
      updatedAt: Date.now(),
    });
  },
});
// The parent looked at this point and the book is right.
export const dismiss = mutation({
  args: { ...id, page: v.number(), text: v.string() },
  handler: async (ctx, { bookId, ...point }): Promise<void> => {
    const { workspaceId, actorId } = await requireEdit(ctx, bookId, "science");
    const seen: string[] = (await notesOf(ctx, bookId, "seen"))?.value ?? [];
    const next = checkId(point satisfies Check);
    if (seen.includes(next)) return;
    await saveNote(ctx, { bookId, workspaceId, actorId }, "seen", [
      ...seen.slice(-99),
      next,
    ]);
  },
});

const outcome = v.object({
  ...workflowScope,
  kind: v.union(v.literal("repaint"), v.literal("restore"), v.literal("pdf")),
});
type Found = Awaited<ReturnType<typeof finished>>;
async function begin(ctx: MutationCtx, { book, actorId }: Found) {
  await limiter.limit(ctx, "scienceEdit", { key: actorId, throws: true });
  if (!generationReady())
    throw new ConvexError("Book generation is temporarily unavailable.");
  const { _id: bookId, workspaceId } = book;
  const scope = { bookId, workspaceId, actorId };
  return {
    scope,
    options: (kind: (typeof outcome)["type"]["kind"]) => ({
      context: { ...scope, kind },
      onComplete: internal.science.edits.finish,
      startAsync: true,
    }),
    mark: (activeWorkflowId: Doc<"books">["activeWorkflowId"]) =>
      ctx.db.patch("books", bookId, {
        activeWorkflowId,
        status: "painting",
        errorMessage: undefined,
        updatedBy: actorId,
        updatedAt: Date.now(),
      }),
  };
}
// Page 0 is the cover. Without a note the painter starts again from the plan.
export const repaint = mutation({
  args: { ...id, page: v.number(), note: v.optional(v.string()) },
  handler: async (ctx, { bookId, page, note }): Promise<void> => {
    const found = await finished(ctx, bookId);
    const change = note?.trim();
    if (change && change.length > 500)
      throw new ConvexError("Describe the change in up to 500 characters.");
    const saved = (await pagesOf(ctx, bookId)).find((p) => p.page === page);
    if (page && !saved) throw new ConvexError(changed);
    const painted = await picturesOf(ctx, bookId);
    const picture = pictureOn(
      page,
      painted.filter((p) => saved?.sources.includes(p._id)),
    );
    const { scope, options, mark } = await begin(ctx, found);
    await reserveRedraw(ctx, found.book, found.actorId);
    const round = painted.filter((p) => p.picture === picture).length;
    await mark(
      await workflow.start(
        ctx,
        internal.science.workflow.change,
        { ...scope, page, picture, round, note: change || undefined },
        options("repaint"),
      ),
    );
  },
});
export const restore = mutation({
  args: { ...id, pictureId: v.id("sciencePictures") },
  handler: async (ctx, { bookId, pictureId }): Promise<void> => {
    const found = await finished(ctx, bookId);
    const { book, workspaceId, actorId } = found;
    const context = { bookId, workspaceId, actorId };
    const chosen = await pictureOf(ctx, context, pictureId);
    if (!isUsable(chosen)) throw new ConvexError(changed);
    const picked = Date.now();
    if (chosen.picture === "cover") {
      await ctx.db.patch("sciencePictures", pictureId, { picked });
      await ctx.db.patch("books", bookId, {
        coverKey: chosen.key,
        revision: book.revision + 1,
        updatedBy: actorId,
        updatedAt: picked,
      });
      return;
    }
    const page = (await pagesOf(ctx, bookId)).find((p) =>
      [mainPicture(p.page, false), mainPicture(p.page, true)].includes(
        chosen.picture,
      ),
    );
    if (!page) throw new ConvexError(changed);
    const { scope, options, mark } = await begin(ctx, found);
    await ctx.db.patch("sciencePictures", pictureId, { picked });
    // Another picture needs its own places for the names.
    await mark(
      await workflow.start(
        ctx,
        internal.science.workflow.change,
        { ...scope, page: page.page, picture: chosen.picture },
        options("restore"),
      ),
    );
  },
});
export const makePdf = mutation({
  args: id,
  handler: async (ctx, { bookId }): Promise<void> => {
    const { scope, options, mark } = await begin(
      ctx,
      await finished(ctx, bookId),
    );
    await mark(
      await workflow.start(
        ctx,
        internal.science.workflow.pdf,
        scope,
        options("pdf"),
      ),
    );
    await ctx.db.patch("books", bookId, { status: "exporting_pdf" });
  },
});
// The reviewer can refuse the new picture. Then the old one stays.
export const accept = internalMutation({
  args: { ...run, picture: v.string() },
  handler: async (ctx, a) => {
    await open(ctx, a);
    const painted = (await picturesOf(ctx, a.bookId)).filter(
      (p) => p.picture === a.picture,
    );
    if (best(painted)?.workflowId !== a.workflowId)
      throw Error("The new picture cannot be used");
  },
});
// A change that fails never takes the finished book away.
export const finish = internalMutation({
  args: {
    context: outcome,
    workflowId: vWorkflowId,
    result: vResultValidator,
  },
  handler: async (ctx, { context, workflowId, result }) => {
    const { bookId, kind } = context;
    const book = await ctx.db.get("books", bookId);
    if (book?.activeWorkflowId !== workflowId || book.status === "deleting")
      return;
    const saved = result.kind === "success";
    await settleRedraw(ctx, book, saved);
    await ctx.db.patch("books", bookId, {
      status: "ready",
      activeWorkflowId: undefined,
      updatedAt: Date.now(),
      revision: book.revision + (saved && kind !== "pdf" ? 1 : 0),
      errorMessage: saved
        ? undefined
        : kind === "pdf"
          ? "We couldn’t create your PDF. Your book is saved. Try exporting it again."
          : kind === "repaint"
            ? "We couldn’t finish that illustration. No redraw was used. Try again or describe a different change."
            : "We couldn’t finish the last step. Your book is saved and you can keep editing.",
    });
    if (!saved) {
      console.error("Science change failed", { bookId, workflowId, kind });
      // Forget the new picture, so that the next change starts from the old one.
      for (const p of await picturesOf(ctx, bookId))
        if (p.workflowId === workflowId)
          await ctx.db.delete("sciencePictures", p._id);
      const latest = await ctx.db
        .query("bookExports")
        .withIndex("by_bookId", (q) => q.eq("bookId", bookId))
        .order("desc")
        .first();
      if (latest?.status === "rendering")
        await ctx.db.patch("bookExports", latest._id, { status: "failed" });
    }
    await workflow.cleanup(ctx, workflowId);
  },
});
