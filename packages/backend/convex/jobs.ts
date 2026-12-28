import {
  vResultValidator,
  vWorkflowId,
  type WorkflowCtx,
  type WorkflowId,
  WorkflowManager,
} from "@convex-dev/workflow";
import { type Infer, v } from "convex/values";
import { z } from "zod";
import { sideBands } from "../artwork";
import { sample as freeSample } from "../catalog";
import { components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { checkPageLimit, load, owned, type WorkflowScope } from "./access";
import { queueReadyEmail } from "./delivery";
import { settleRedraw } from "./redraws";
import {
  activity,
  character,
  coverSpec,
  type failedPicture,
  format,
  pageArgs,
  scene,
  status,
  storyPicture,
  styleSheet,
  tier,
  usage,
  workflowScope,
} from "./schema";

export const workflow = new WorkflowManager(components.workflow, {
  // The picture line has its own limit. See pictures.ts.
  workpoolOptions: { maxParallelism: 10 },
});
const run = { ...workflowScope, workflowId: vWorkflowId };
const coverReview = {
  kind: v.literal("coverQA"),
  previous: v.optional(
    v.object({ key: v.string(), issues: v.array(v.string()) }),
  ),
};
const pageReview = {
  kind: v.literal("qa"),
  pageId: v.id("pages"),
  previous: v.optional(v.id("pageVersions")),
};
export const finishing = v.optional(
  v.object({
    autoRepair: v.boolean(),
    skipDrafts: v.boolean(),
  }),
);
// Prioritise mistaken identity and empty sides over several less severe discrepancies.
function severity(issues: string[]) {
  return issues.reduce(
    (score, issue) =>
      score + (issue.startsWith("identity:") || issue === sideBands ? 10 : 1),
    0,
  );
}
export const repairs = internalQuery({
  args: run,
  handler: async (ctx, a) => {
    const { book, pages } = await load(ctx, a);
    if (
      book.activeWorkflowId !== a.workflowId ||
      book.status !== "generating_finals"
    )
      throw Error("Inactive workflow");
    const cover =
      book.coverKey && book.coverIssues?.length
        ? { key: book.coverKey, issues: book.coverIssues }
        : null;
    const candidates = pages.flatMap((p) =>
      p.version?.tier === "final" && p.version.qaIssues.length
        ? [
            {
              pageId: p._id,
              previous: p.version._id,
              issues: p.version.qaIssues,
            },
          ]
        : [],
    );
    candidates.sort((a, b) => severity(b.issues) - severity(a.issues));
    return { cover, pages: candidates.slice(0, cover ? 1 : 2) };
  },
});
export const task = v.union(
  v.object({ kind: v.literal("narrate") }),
  v.object({ kind: v.literal("design") }),
  v.object({ kind: v.literal("storyboard") }),
  v.object({ kind: v.literal("translate"), sourceLanguage: v.string() }),
  v.object(coverReview),
  v.object(pageReview),
  ...storyPicture.members,
);
export const job = { ...run, operation: v.string() };
export function savedOperation(
  ctx: QueryCtx,
  { bookId, operation }: Pick<WorkflowScope, "bookId"> & { operation: string },
) {
  return ctx.db
    .query("usageEvents")
    .withIndex("by_operation", (q) =>
      q.eq("bookId", bookId).eq("operation", operation),
    )
    .first();
}
// Add the cost of one finished job to the book.
export async function charge(
  ctx: MutationCtx,
  { _id: bookId, workspaceId, totalCostMicros }: Doc<"books">,
  a: {
    actorId: string;
    operation: string;
    stage: string;
    usage: { [K in keyof typeof usage]: Infer<(typeof usage)[K]> };
  },
) {
  const now = Date.now();
  await ctx.db.insert("usageEvents", {
    ...a.usage,
    workspaceId,
    bookId,
    actorId: a.actorId,
    operation: a.operation,
    stage: a.stage,
    createdAt: now,
  });
  await ctx.db.patch("books", bookId, {
    totalCostMicros: totalCostMicros + a.usage.costMicros,
    activity: undefined,
    updatedAt: now,
  });
}

// Report handoffs within an action without changing the durable workflow's step order.
export const report = internalMutation({
  args: { ...job, activity },
  handler: async (ctx, a) => {
    const book = owned(await ctx.db.get("books", a.bookId), a.workspaceId);
    if (
      book.activeWorkflowId !== a.workflowId ||
      !book.status.startsWith("generating_") ||
      book.activity === a.activity
    )
      return;
    const done = await savedOperation(ctx, a);
    if (!done) await ctx.db.patch("books", a.bookId, { activity: a.activity });
  },
});
export const snapshot = internalQuery({
  args: job,
  handler: async (ctx, a) => {
    const data = await load(ctx, a);
    if (
      data.book.activeWorkflowId !== a.workflowId ||
      data.book.status === "deleting"
    )
      throw Error("Inactive workflow");
    const done = await savedOperation(ctx, a);
    return done ? null : data;
  },
});
const result = v.union(
  v.object({
    kind: v.literal("narrate"),
    text: v.string(),
    firstDraft: v.optional(v.string()),
  }),
  v.object({
    kind: v.literal("design"),
    styleSheet,
    coverSpec,
    characters: v.array(v.object(character)),
  }),
  v.object({ kind: v.literal("sheet"), key: v.string() }),
  v.object({ kind: v.literal("storyboard"), pages: v.array(v.object(scene)) }),
  v.object({
    kind: v.literal("translate"),
    title: v.string(),
    subtitle: v.string(),
    narration: v.optional(v.string()),
    pages: v.array(
      v.object({
        pageId: v.id("pages"),
        captions: v.array(
          v.object({ vignetteId: v.string(), bubbleText: v.string() }),
        ),
      }),
    ),
  }),
  v.object({ kind: v.literal("cover"), key: v.string() }),
  v.object({
    ...coverReview,
    issues: v.array(v.string()),
    unchecked: v.optional(v.boolean()),
  }),
  v.object({
    kind: v.literal("page"),
    ...pageArgs,
    key: v.string(),
    prompt: v.string(),
    references: v.array(v.string()),
    width: v.number(),
    height: v.number(),
  }),
  v.object({
    ...pageReview,
    issues: v.array(v.string()),
    lowCaptions: v.optional(v.array(v.number())),
    unchecked: v.optional(v.boolean()),
  }),
);
export const save = internalMutation({
  args: { ...job, usage: v.object(usage), result },
  handler: async (ctx, a) => {
    const { bookId, workspaceId, result: r, usage } = a;
    const id = { bookId, workspaceId, createdBy: a.actorId };
    const book = owned(await ctx.db.get("books", bookId), workspaceId);
    if (book.activeWorkflowId !== a.workflowId || book.status === "deleting")
      throw Error("Inactive workflow");
    if (await savedOperation(ctx, a)) return;
    const now = Date.now();
    await charge(ctx, book, { ...a, stage: r.kind });
    if (r.kind === "sheet" || r.kind === "page" || r.kind === "cover")
      await settleRedraw(ctx, book, true);
    switch (r.kind) {
      case "narrate":
        return ctx.db.patch("books", bookId, {
          narration: r.text,
          firstDraft: r.firstDraft,
        });
      case "design":
        await ctx.db.patch("books", bookId, {
          title: r.coverSpec.title,
          coverSpec: r.coverSpec,
          styleSheet: r.styleSheet,
        });
        for (const c of r.characters)
          await ctx.db.insert("characters", {
            ...id,
            ...c,
            sheetVersion: 0,
            approved: false,
            updatedAt: now,
          });
        return;
      case "sheet": {
        const { characters } = await load(ctx, id);
        for (const c of characters)
          await ctx.db.patch("characters", c._id, {
            sheetVersion: book.sheetVersion + 1,
            ...(book.edition === "mini" ? { approved: true } : {}),
            sheetImageKey: r.key,
            updatedAt: now,
          });
        return ctx.db.patch("books", bookId, {
          sheetVersion: book.sheetVersion + 1,
          sheetNeedsUpdate: undefined,
        });
      }
      case "storyboard":
        checkPageLimit(book, r.pages.length);
        if (
          r.pages.length !== book.targetPageCount ||
          (await ctx.db
            .query("pages")
            .withIndex("by_bookId_pageNumber", (q) => q.eq("bookId", bookId))
            .first())
        )
          throw Error("Invalid storyboard length");
        for (const page of r.pages)
          await ctx.db.insert("pages", {
            ...id,
            ...page,
            versionCount: 0,
            status: "pending",
            updatedAt: now,
          });
        return;
      case "translate": {
        if (!book.coverSpec) throw Error("Missing cover spec");
        await ctx.db.patch("books", bookId, {
          title: r.title,
          coverSpec: {
            ...book.coverSpec,
            title: r.title,
            subtitle: r.subtitle,
          },
          narration: r.narration,
          revision: book.revision + 1,
        });
        for (const item of r.pages) {
          const page = owned(
            await ctx.db.get("pages", item.pageId),
            workspaceId,
          );
          if (
            page.bookId !== bookId ||
            page.vignettes.length !== item.captions.length
          )
            throw Error("Wrong translated page");
          const vignettes = page.vignettes.map((vignette, i) => {
            const caption = item.captions[i];
            if (!caption || caption.vignetteId !== vignette.vignetteId)
              throw Error("Wrong translated panel");
            return { ...vignette, bubbleText: caption.bubbleText };
          });
          await ctx.db.patch("pages", page._id, {
            vignettes,
            updatedAt: now,
          });
        }
        return;
      }
      case "cover":
        return ctx.db.patch("books", bookId, {
          coverKey: r.key,
          coverVersion: (book.coverVersion ?? 0) + 1,
          revision: book.revision + 1,
          coverIssues: undefined,
        });
      case "coverQA":
        // Keep the known original when a correction cannot be verified.
        if (
          r.previous &&
          (r.unchecked || severity(r.issues) >= severity(r.previous.issues))
        )
          return ctx.db.patch("books", bookId, {
            coverKey: r.previous.key,
            coverIssues: r.previous.issues,
          });
        if (r.unchecked) return;
        return ctx.db.patch("books", bookId, { coverIssues: r.issues });
      case "page":
      case "qa": {
        const page = owned(await ctx.db.get("pages", r.pageId), workspaceId);
        if (page.bookId !== bookId) throw Error("Wrong page");
        if (r.kind === "qa") {
          if (!page.activeVersionId) throw Error("Missing artwork");
          const current = owned(
            await ctx.db.get("pageVersions", page.activeVersionId),
            workspaceId,
          );
          if (current.pageId !== page._id || current.bookId !== bookId)
            throw Error("Wrong version");
          await ctx.db.patch("pageVersions", current._id, {
            lowCaptions: r.lowCaptions,
            ...(r.unchecked
              ? { qaSkipped: true }
              : { qaPassed: !r.issues.length, qaIssues: r.issues }),
          });
          if (r.previous) {
            const original = owned(
              await ctx.db.get("pageVersions", r.previous),
              workspaceId,
            );
            if (original.pageId !== page._id || original.bookId !== bookId)
              throw Error("Wrong version");
            if (
              r.unchecked ||
              severity(r.issues) >= severity(original.qaIssues)
            )
              return ctx.db.patch("pages", page._id, {
                activeVersionId: original._id,
                status: "qa_flagged",
                updatedAt: now,
              });
          }
          return ctx.db.patch("pages", page._id, {
            status: r.issues.length ? "qa_flagged" : "ready",
            updatedAt: now,
          });
        }
        const activeVersionId = await ctx.db.insert("pageVersions", {
          ...id,
          pageId: r.pageId,
          versionNumber: page.versionCount + 1,
          tier: r.tier,
          kind: r.instruction ? "edit" : "generate",
          model: usage.model,
          promptUsed: r.prompt,
          editInstruction: r.instruction,
          referenceKeys: r.references,
          imageKey: r.key,
          width: r.width,
          height: r.height,
          costMicros: usage.costMicros,
          qaIssues: [],
          createdAt: now,
        });
        await ctx.db.patch("books", bookId, { revision: book.revision + 1 });
        await ctx.db.patch("pages", r.pageId, {
          versionCount: page.versionCount + 1,
          activeVersionId,
          status: r.tier === "draft" ? "ready" : "generating",
          updatedAt: now,
        });
        return;
      }
    }
  },
});
export const artworkCopied = internalMutation({
  args: run,
  handler: async (ctx, a) => {
    const book = owned(await ctx.db.get("books", a.bookId), a.workspaceId);
    if (book.activeWorkflowId !== a.workflowId || book.status === "deleting")
      throw Error("Inactive workflow");
    if (book.copyingFrom)
      await ctx.db.patch("books", book._id, { copyingFrom: undefined });
  },
});
export const transition = internalMutation({
  args: { ...run, status, pageId: v.optional(v.id("pages")) },
  handler: async (ctx, a) => {
    const { book, pages } = await load(ctx, a);
    if (book.activeWorkflowId !== a.workflowId || book.status === "deleting")
      throw Error("Inactive workflow");
    await ctx.db.patch("books", book._id, {
      status: a.status,
      activity: undefined,
      updatedAt: Date.now(),
    });
    if (a.status === "generating_drafts" || a.status === "generating_finals") {
      const targets =
        book.edition !== "preview"
          ? pages
          : book.sampleRedrawn
            ? pages.filter((p) => p.activeVersionId)
            : pages.slice(0, freeSample.pages);
      for (const p of targets)
        if (!a.pageId || p._id === a.pageId)
          await ctx.db.patch("pages", p._id, { status: "generating" });
    }
    return pages.map((p) => p._id);
  },
});
export async function failedSteps(ctx: MutationCtx, workflowId: WorkflowId) {
  const steps = await workflow.listSteps(ctx, workflowId, {
    order: "asc",
    paginationOpts: { numItems: 256, cursor: null },
  });
  return steps.page.filter((s) => s.runResult?.kind === "failed");
}
// The workflow stores step arguments without a type.
const pictureStep = z.object({
  task: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("sheet") }),
    z.object({ kind: z.literal("cover") }),
    z.object({ kind: z.literal("page"), pageId: z.string() }),
  ]),
});
async function findFailedPictures(
  ctx: MutationCtx,
  workflowId: WorkflowId,
  pages: Doc<"pages">[],
): Promise<Infer<typeof failedPicture>[]> {
  const steps = await failedSteps(ctx, workflowId);
  return steps.flatMap(({ args }): Infer<typeof failedPicture>[] => {
    const { data } = pictureStep.safeParse(args);
    if (!data) return [];
    const { task } = data;
    if (task.kind !== "page") return [task];
    const page = pages.find((p) => p._id === task.pageId);
    return page ? [{ kind: task.kind, pageId: page._id }] : [];
  });
}
export const finish = internalMutation({
  args: {
    // Set for changes to a finished book, which stays usable if they fail.
    context: v.object({ ...workflowScope, finished: v.optional(v.boolean()) }),
    workflowId: vWorkflowId,
    result: vResultValidator,
  },
  handler: async (ctx, a) => {
    const { bookId, workspaceId } = a.context;
    const book = await ctx.db.get("books", bookId);
    if (
      !book ||
      book.workspaceId !== workspaceId ||
      book.activeWorkflowId !== a.workflowId ||
      book.status === "deleting"
    )
      return;
    const now = Date.now();
    if (a.result.kind === "success") {
      await ctx.db.patch("books", bookId, {
        status: "ready",
        activity: undefined,
        activeWorkflowId: undefined,
        errorMessage: undefined,
        updatedAt: now,
      });
      if (!a.context.finished) await queueReadyEmail(ctx, book);
      await workflow.cleanup(ctx, a.workflowId);
      return;
    }
    console.error("Book workflow failed", {
      bookId,
      workflowId: a.workflowId,
      status: book.status,
      result: a.result.kind,
    });
    const { pages, latest } = await load(ctx, a.context);
    const complete =
      !!book.coverKey && pages.every((p) => p.version?.tier === "final");
    const usable = a.context.finished || complete;
    // A retry resumes the same reservation. A terminal failure returns it.
    if (usable) await settleRedraw(ctx, book, false);
    const failedPictures = usable
      ? []
      : await findFailedPictures(ctx, a.workflowId, pages);
    const errorMessage = !usable
      ? failedPictures.length
        ? "We couldn’t draw everything. Your progress is saved. Try again. If it keeps failing, change the details below first."
        : "We couldn’t finish this step. Your progress is saved. Try again."
      : book.status === "exporting_pdf"
        ? "We couldn’t create your PDF. Your book is saved. Try exporting it again."
        : book.pendingRedraw
          ? "We couldn’t finish that illustration. No redraw was used. Try again or describe a different change."
          : "We couldn’t finish the last step. Your book is saved and you can keep editing.";
    await ctx.db.patch("books", bookId, {
      activity: undefined,
      errorMessage,
      updatedAt: now,
      ...(usable
        ? {
            status: "ready" as const,
            activeWorkflowId: undefined,
          }
        : {
            status: "failed" as const,
            failedStatus: book.status,
            failedPictures,
          }),
    });
    for (const p of pages)
      if (p.status === "generating")
        await ctx.db.patch("pages", p._id, {
          status:
            !usable || !p.version
              ? "failed"
              : p.version.qaPassed === false
                ? "qa_flagged"
                : "ready",
        });
    if (latest?.status === "rendering")
      await ctx.db.patch("bookExports", latest._id, {
        status: "failed",
        errorMessage,
      });
    if (usable) await workflow.cleanup(ctx, a.workflowId);
  },
});
// Finish the other pictures before the book pauses, so the author sees every problem at once.
export async function all(work: Promise<unknown>[]) {
  const results = await Promise.allSettled(work);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}
// Workflows started before the picture line existed must replay their original steps.
export const queued = v.optional(v.boolean());
function runner(
  step: WorkflowCtx,
  scope: WorkflowScope & { queued?: boolean },
) {
  const base = {
    bookId: scope.bookId,
    workspaceId: scope.workspaceId,
    actorId: scope.actorId,
    workflowId: step.workflowId,
  };
  async function invoke(task: Infer<typeof taskValidator>, repairId?: string) {
    const operation = step.workflowId + (repairId ?? JSON.stringify(task));
    if (
      scope.queued &&
      (task.kind === "sheet" || task.kind === "cover" || task.kind === "page")
    ) {
      await step.runWorkflow(internal.pictures.draw, {
        ...base,
        task,
        operation,
      });
      return;
    }
    await step.runAction(
      internal.render.generate,
      { ...base, task, operation },
      // Wait about 5, 20 and 80 seconds to outlast short provider outages.
      { retry: { maxAttempts: 4, initialBackoffMs: 5000, base: 4 } },
    );
  }
  const change = (
    status: Infer<typeof statusValidator>,
    pageId?: Infer<typeof pageArgs.pageId>,
  ) => step.runMutation(internal.jobs.transition, { ...base, status, pageId });
  async function page(args: Infer<typeof pageValidator>) {
    await invoke({ kind: "page", ...args });
    if (args.tier === "final")
      await invoke({ kind: "qa", pageId: args.pageId });
  }
  async function pdf(format: Infer<typeof formatValidator>) {
    await change("exporting_pdf");
    const exportId = await step.runMutation(internal.exports.begin, {
      ...base,
      format,
    });
    await step.runAction(
      internal.render.renderBookPdf,
      { ...base, exportId },
      { retry: true },
    );
  }
  return { invoke, change, page, pdf };
}
const taskValidator = task,
  statusValidator = status,
  formatValidator = format,
  pageValidator = v.object(pageArgs);
export const createBookWorkflow = workflow
  .define({
    args: {
      ...workflowScope,
      keepNarration: v.boolean(),
      automatic: v.optional(v.boolean()),
      preview: v.optional(v.boolean()),
      planFirst: v.optional(v.boolean()),
      checkSample: v.optional(v.boolean()),
      reviewStoryboard: v.boolean(),
      finishing,
      queued,
    },
  })
  .handler(async (step, a): Promise<void> => {
    const { invoke, change, page, pdf } = runner(step, a);
    if (!a.keepNarration) await invoke({ kind: "narrate" });
    await invoke({ kind: "design" });
    let reuseSheet = false;
    if (a.preview) {
      // Workflows started before plan review must replay their original steps.
      if (!a.planFirst) await invoke({ kind: "sheet", round: 0 });
      await change("generating_storyboard");
      await invoke({ kind: "storyboard" });
      let sample = true;
      if (a.planFirst) {
        await change("plan_ready");
        sample = await step.awaitEvent({
          name: "sample",
          validator: v.boolean(),
        });
        if (sample) await invoke({ kind: "sheet", round: 0 });
      }
      if (sample) {
        const ids = await change("generating_drafts");
        // Keep the original page IDs even if the author reorders the book.
        const sampleIds = ids.slice(0, freeSample.pages);
        async function drawSample(pass: string) {
          await all(
            sampleIds.map(async (pageId) => {
              await invoke(
                { kind: "page", pageId, tier: "draft" },
                `${pass}-${pageId}`,
              );
              await invoke({ kind: "qa", pageId }, `${pass}-check-${pageId}`);
            }),
          );
        }
        if (a.checkSample) await drawSample("sample");
        else
          await all(sampleIds.map((pageId) => page({ pageId, tier: "draft" })));
        await change("preview_ready");
        // Keep the same event name and step order for already illustrated previews.
        let decision = await step.awaitEvent({ name: "purchase" });
        let round = 0;
        while (decision === "redraw" || decision === "redrawWithSheet") {
          // Replay the original redraw with its saved operation IDs.
          round++;
          const pass = round === 1 ? "redraw" : `redraw-${round}`;
          if (decision === "redrawWithSheet")
            await invoke({ kind: "sheet", round: 0 }, `${pass}-sheet`);
          await change("generating_drafts");
          await drawSample(pass);
          await change("preview_ready");
          decision = await step.awaitEvent({ name: "purchase" });
        }
        if ((a.planFirst || round > 0) && typeof decision !== "boolean")
          throw Error("Invalid purchase decision");
        reuseSheet = (!!a.planFirst || round > 0) && decision === true;
      }
    }
    for (let round = 1; ; round++) {
      if (!reuseSheet || round > 1) await invoke({ kind: "sheet", round });
      if (a.automatic) {
        await change("generating_storyboard");
        break;
      }
      await change("awaiting_character_approval");
      if (await step.awaitEvent({ name: "characters", validator: v.boolean() }))
        break;
    }
    if (!a.preview) await invoke({ kind: "storyboard" });
    let drafts = !a.finishing?.skipDrafts;
    if (a.reviewStoryboard) {
      await change("awaiting_storyboard_approval");
      drafts = await step.awaitEvent({
        name: "storyboard",
        validator: v.boolean(),
      });
    }
    if (drafts) {
      const ids = await change("generating_drafts");
      await all(ids.map((pageId) => page({ pageId, tier: "draft" })));
      await change("reviewing_drafts");
      await step.awaitEvent({ name: "finals" });
    }
    const ids = await change("generating_finals");
    const cover = async () => {
      await invoke({ kind: "cover" });
      await invoke({ kind: "coverQA" });
    };
    // Preserve the step order of workflows started before these options existed.
    if (a.finishing) await cover();
    await all([
      ...ids.map((pageId) => page({ pageId, tier: "final", useDraft: drafts })),
      ...(a.finishing ? [] : [cover()]),
    ]);
    if (a.finishing?.autoRepair) {
      const plan = await step.runQuery(internal.jobs.repairs, {
        bookId: a.bookId,
        workspaceId: a.workspaceId,
        actorId: a.actorId,
        workflowId: step.workflowId,
      });
      if (plan.cover) {
        await invoke(
          {
            kind: "cover",
            correction: plan.cover.issues.join("\n"),
          },
          "repair-cover",
        );
        await invoke(
          { kind: "coverQA", previous: plan.cover },
          "check-repaired-cover",
        );
      }
      for (const fix of plan.pages) {
        await invoke(
          {
            kind: "page",
            tier: "final",
            pageId: fix.pageId,
            instruction: fix.issues.join("\n"),
          },
          `repair-${fix.pageId}`,
        );
        await invoke({
          kind: "qa",
          pageId: fix.pageId,
          previous: fix.previous,
        });
      }
    }
    await pdf("digital");
  });
export const regeneratePageWorkflow = workflow
  .define({
    args: { ...workflowScope, pageId: pageArgs.pageId, tier, queued },
  })
  .handler(async (step, a): Promise<void> => {
    const r = runner(step, a);
    await r.change(
      a.tier === "draft" ? "generating_drafts" : "generating_finals",
      a.pageId,
    );
    await r.page({ pageId: a.pageId, tier: a.tier });
  });
export const editPageWorkflow = workflow
  .define({
    args: {
      ...workflowScope,
      pageId: pageArgs.pageId,
      instruction: v.string(),
      queued,
    },
  })
  .handler(async (step, a): Promise<void> => {
    const r = runner(step, a);
    await r.change("generating_finals", a.pageId);
    await r.page({
      pageId: a.pageId,
      tier: "final",
      instruction: a.instruction,
    });
  });
export const exportBookPdfWorkflow = workflow
  .define({ args: { ...workflowScope, format } })
  .handler(async (step, a): Promise<void> => runner(step, a).pdf(a.format));

export const regenerateCoverWorkflow = workflow
  .define({ args: { ...workflowScope, queued } })
  .handler(async (step, a): Promise<void> => {
    const { invoke } = runner(step, a);
    await invoke({ kind: "cover" });
    await invoke({ kind: "coverQA" });
  });

export const translateBookWorkflow = workflow
  .define({
    args: {
      ...workflowScope,
      sourceLanguage: v.string(),
      sourceCoverKey: v.string(),
      sourceKeys: v.array(v.string()),
      queued,
    },
  })
  .handler(async (step, a): Promise<void> => {
    const { invoke, pdf } = runner(step, a);
    await step.runAction(
      internal.render.copyArtwork,
      {
        bookId: a.bookId,
        workspaceId: a.workspaceId,
        actorId: a.actorId,
        workflowId: step.workflowId,
        sourceKeys: a.sourceKeys,
      },
      { retry: { maxAttempts: 4, initialBackoffMs: 2000, base: 2 } },
    );
    await invoke({ kind: "translate", sourceLanguage: a.sourceLanguage });
    await invoke({ kind: "cover", sourceCoverKey: a.sourceCoverKey });
    await invoke({ kind: "coverQA" });
    const plan = await step.runQuery(internal.jobs.repairs, {
      bookId: a.bookId,
      workspaceId: a.workspaceId,
      actorId: a.actorId,
      workflowId: step.workflowId,
    });
    if (plan.cover) {
      await invoke(
        {
          kind: "cover",
          correction: plan.cover.issues.join("\n"),
        },
        "repair-cover",
      );
      await invoke(
        { kind: "coverQA", previous: plan.cover },
        "check-repaired-cover",
      );
    }
    await pdf("digital");
  });
