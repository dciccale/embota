"use node";
import { vWorkflowId } from "@convex-dev/workflow";
import { estimate, models } from "@embota/press";
import { illustrate, isBusy } from "@embota/press/ai";
import {
  authorNotes,
  bibleSchema,
  briefSchema,
  coverPrompt,
  type Page,
  pagePrompt,
  pageReview,
  placeCaptions,
  sheetPrompt,
} from "@embota/world-stories";
import {
  design,
  editPrompt,
  inspect,
  narrate,
  storyboard,
} from "@embota/world-stories/ai";
import { renderBookPdf as assemble } from "@embota/world-stories/pdf";
import { type Infer, v } from "convex/values";
import { copyKey, coveredFace, type Size, sideBands, sizes } from "../artwork";
import { hasSideBands } from "../borders";
import { avoidFaces } from "../captions";
import { internal } from "./_generated/api";
import { type ActionCtx, internalAction } from "./_generated/server";
import { job, task } from "./jobs";
import { attempt, type outcome as pictureOutcome } from "./pictures";
import { type activity, type format, workflowScope } from "./schema";
import { exportKey, prefix, storage } from "./storage";

// The studio shows the original when a copy is missing, so a failure is not fatal.
async function addCopies(
  store: ReturnType<typeof storage>,
  key: string,
  bytes?: Uint8Array,
) {
  try {
    // Load the native library here so that a load error cannot stop generation.
    const { default: sharp } = await import("sharp");
    const original = bytes ?? (await store.read(key));
    const copy = async (size: Size) =>
      store.put(
        copyKey(key, size),
        await sharp(original)
          .resize({
            width: sizes[size],
            height: sizes[size],
            fit: "inside",
            withoutEnlargement: true,
          })
          .flatten({ background: "#ffffff" })
          .jpeg({ quality: 80, mozjpeg: true })
          .toBuffer(),
      );
    await Promise.all([copy("small"), copy("view")]);
  } catch (error) {
    console.error("Could not save smaller copies", {
      key,
      error: error instanceof Error ? error.name : "Unknown",
    });
  }
}
async function emptySides(art?: Uint8Array): Promise<string[]> {
  try {
    return art && (await hasSideBands(art)) ? [sideBands] : [];
  } catch (error) {
    console.error("Could not check the picture edges", {
      error: error instanceof Error ? error.name : "Unknown",
    });
    return [];
  }
}
// Run once after an upgrade to add copies to existing books. Safe to repeat.
export const addMissingCopies = internalAction({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, { cursor }): Promise<void> => {
    const { scope, keys, next } = await ctx.runQuery(internal.assets.artwork, {
      cursor: cursor ?? null,
    });
    if (scope) {
      const store = storage(scope);
      for (let i = 0; i < keys.length; i += 4)
        await Promise.all(
          keys.slice(i, i + 4).map((key) => addCopies(store, key)),
        );
    }
    if (next)
      await ctx.scheduler.runAfter(0, internal.render.addMissingCopies, {
        cursor: next,
      });
  },
});
const jobArgs = v.object({ ...job, task });
async function perform(
  ctx: ActionCtx,
  { task, ...a }: Infer<typeof jobArgs>,
): Promise<void> {
  const data = await ctx.runQuery(internal.jobs.snapshot, a);
  if (!data) return;
  const { book, pages, characters } = data;
  const brief = briefSchema.parse(book);
  const notes = authorNotes({ title: book.draftTitle, pages: book.pagePlan });
  const store = storage(a);
  const report = async (step: Infer<typeof activity>): Promise<void> => {
    await ctx.runMutation(internal.jobs.report, { ...a, activity: step });
  };
  // Parallel page jobs already report their own progress through page versions.
  if (task.kind === "page" || task.kind === "qa") {
    if (
      book.pendingRedraw ||
      (task.kind === "page" ? task.instruction : task.previous)
    )
      await report(task.kind === "page" ? "pageEdit" : "pageCheck");
  } else {
    await report(task.kind);
  }
  if (task.kind === "narrate") {
    const { value, usage, firstDraft } = await narrate(brief, report, notes);
    await ctx.runMutation(internal.jobs.save, {
      ...a,
      usage,
      result: { kind: task.kind, text: value, firstDraft },
    });
    return;
  }
  if (!book.narration) throw Error("Missing narration");
  if (task.kind === "design") {
    const { value, usage } = await design(brief, book.narration, notes);
    if (book.draftTitle) value.coverSpec.title = book.draftTitle;
    await ctx.runMutation(internal.jobs.save, {
      ...a,
      usage,
      result: { kind: task.kind, ...value },
    });
    return;
  }
  const bible = bibleSchema.parse({ ...book, characters });
  for (const [i, character] of bible.characters.entries()) {
    const note = characters[i]?.artNote;
    if (note)
      character.description +=
        "\nAuthor's visual changes (override conflicting appearance details in the original description and scenes): " +
        note;
  }
  if (task.kind === "storyboard") {
    const plan = book.pagePlan;
    const { value, usage } = await storyboard(
      brief,
      book.narration,
      bible,
      report,
      plan,
    );
    await ctx.runMutation(internal.jobs.save, {
      ...a,
      usage,
      result: { kind: task.kind, pages: placeCaptions(value, plan) },
    });
    return;
  }
  // An unavailable checker must not discard finished artwork.
  async function check(spec: unknown, keys: string[]) {
    const images = await Promise.all(keys.map(store.read));
    const bands = await emptySides(images[images.length - 1]);
    try {
      const { value: issues, usage } = await inspect(spec, images);
      return { issues: [...bands, ...issues], usage };
    } catch (error) {
      console.error("Artwork check unavailable", {
        bookId: a.bookId,
        task: task.kind,
        error: error instanceof Error ? error.name : "Unknown",
      });
      return {
        issues: bands,
        usage: estimate(models.text),
        unchecked: bands.length ? undefined : true,
      };
    }
  }
  // Without this check, captions stay at the top.
  async function findPlaces(page: Page, key: string) {
    try {
      return await avoidFaces(page, book.aspectRatio, await store.read(key));
    } catch (error) {
      console.error("Could not check the caption places", {
        bookId: a.bookId,
        task: task.kind,
        error: error instanceof Error ? error.name : "Unknown",
      });
      return { low: [], blocked: [], usage: null };
    }
  }
  async function image(
    path: string,
    prompt: string,
    references: string[],
    tier: "draft" | "final" = "final",
  ) {
    const art = await illustrate({
      prompt,
      tier,
      aspectRatio: task.kind === "sheet" ? "landscape" : book.aspectRatio,
      images: await Promise.all(references.map(store.read)),
    });
    const key = prefix(a) + path + "." + art.type;
    await store.put(key, art.value);
    await addCopies(store, key, art.value);
    return { key, usage: art.usage, width: art.width, height: art.height };
  }
  if (task.kind === "sheet") {
    const refs = characters.flatMap((c) =>
      c.referencePhotoKey ? [c.referencePhotoKey] : [],
    );
    const sampleRedraw = task.round === 0 && book.sampleRedrawn;
    // Keep the approved look when the author asks for a change. Otherwise start fresh.
    const previous =
      task.round === 1 || sampleRedraw || book.sheetNeedsUpdate
        ? characters.find((c) => c.sheetImageKey)?.sheetImageKey
        : undefined;
    if (previous) refs.push(previous);
    const { key, usage } = await image(
      sampleRedraw
        ? `characters/sheet-sample-redraw-${book.sheetVersion + 1}`
        : "characters/sheet-v" + task.round,
      (previous
        ? "The last image is the previous sheet. Use it as a reference. Apply the current descriptions, each author's visual change and any reference photo, and preserve all other details. "
        : "") +
        sheetPrompt(
          bible,
          characters.filter((c) => c.referencePhotoKey).map((c) => c.slug),
        ),
      refs,
      task.round === 0 ? "draft" : "final",
    );
    await ctx.runMutation(internal.jobs.save, {
      ...a,
      usage,
      result: { kind: task.kind, key },
    });
    return;
  }
  const sheet = characters[0]?.sheetImageKey;
  if (!sheet) throw Error("Missing approved sheet");
  // A new picture must not copy the empty sides of the old one.
  const correction =
    task.kind === "cover"
      ? task.correction
      : task.kind === "page"
        ? task.instruction
        : undefined;
  const startOver = !!correction?.includes(sideBands);
  if (task.kind === "cover") {
    const { key, usage } = await image(
      "cover/v" + ((book.coverVersion ?? 0) + 1),
      (task.correction && !startOver
        ? "Correct the first cover using the second image as authoritative character sheet. Keep all unaffected art. "
        : "") +
        coverPrompt(bible, book.aspectRatio) +
        (task.correction ? " Corrections: " + task.correction : ""),
      task.correction && !startOver && book.coverKey
        ? [book.coverKey, sheet]
        : [sheet],
    );
    await ctx.runMutation(internal.jobs.save, {
      ...a,
      usage,
      result: { kind: task.kind, key },
    });
    return;
  }
  if (task.kind === "coverQA") {
    if (!book.coverKey) throw Error("Missing cover");
    const { usage, ...review } = await check(
      { ...bible.coverSpec, cast: bible.characters },
      [sheet, book.coverKey],
    );
    await ctx.runMutation(internal.jobs.save, {
      ...a,
      usage,
      result: { ...task, ...review },
    });
    return;
  }
  const page = pages.find((p) => p._id === task.pageId);
  if (!page) throw Error("Missing page");
  const current = page.version?.imageKey;
  if (task.kind === "qa") {
    if (!current) throw Error("Missing page art");
    const [{ usage, ...review }, captions] = await Promise.all([
      check(pageReview(page, bible), [
        sheet,
        ...(book.coverKey && book.coverIssues?.length === 0
          ? [book.coverKey]
          : []),
        current,
      ]),
      findPlaces(page, current),
    ]);
    const hidden = captions.blocked.map(coveredFace);
    await ctx.runMutation(internal.jobs.save, {
      ...a,
      usage: estimate(
        models.text,
        usage.inputTokens + (captions.usage?.inputTokens ?? 0),
        usage.outputTokens + (captions.usage?.outputTokens ?? 0),
      ),
      result: {
        ...task,
        issues: [...review.issues, ...hidden],
        unchecked: hidden.length ? undefined : review.unchecked,
        lowCaptions: captions.low,
      },
    });
    return;
  }
  if (task.instruction && !current) throw Error("Missing edit source");
  const edited = startOver ? undefined : task.instruction;
  const references = edited && current ? [current, sheet] : [sheet];
  const draft = page.version?.tier === "draft" ? page.version : null;
  // Keep known mistakes out of the reference images, even after checkout.
  if (task.useDraft && draft && !draft.qaIssues.length && current)
    references.push(current);
  const prompt = edited
    ? editPrompt(edited)
    : pagePrompt(
        page,
        bible,
        startOver ? correction?.split("\n") : draft?.qaIssues,
      );
  const { usage, ...art } = await image(
    "pages/" +
      page.pageNumber +
      "/" +
      task.tier +
      "-v" +
      (page.versionCount + 1) +
      "-" +
      page._id,
    prompt,
    references,
    task.tier,
  );
  await ctx.runMutation(internal.jobs.save, {
    ...a,
    usage,
    result: { ...task, ...art, prompt, references },
  });
}
export const generate = internalAction({
  args: { ...job, task },
  handler: async (ctx, a) => {
    try {
      await perform(ctx, a);
    } catch {
      // Provider errors can contain prompts or generated text.
      throw Error("Book generation failed at " + a.task.kind);
    }
  },
});
// Draw one picture from the line and report the outcome.
export const paint = internalAction({
  args: attempt,
  handler: async (ctx, a): Promise<void> => {
    const picture = await ctx.runQuery(internal.pictures.current, a);
    if (!picture) return;
    let outcome: Infer<typeof pictureOutcome> = { kind: "drawn" };
    try {
      await perform(ctx, picture);
    } catch (error) {
      if (isBusy(error)) outcome = { kind: "busy" };
      else {
        console.error("Could not draw a picture", {
          bookId: picture.bookId,
          task: picture.task.kind,
          error: error instanceof Error ? error.name : "Unknown",
        });
        outcome = { kind: "failed", error: "Picture generation failed." };
      }
    }
    await ctx.runMutation(internal.pictures.settle, { ...a, outcome });
  },
});
async function compressJpeg(
  bytes: Uint8Array,
  options: { maxSide?: number; quality: number },
): Promise<Uint8Array> {
  try {
    const { default: sharp } = await import("sharp");
    let pipeline = sharp(bytes);
    if (options.maxSide)
      pipeline = pipeline.resize({
        width: options.maxSide,
        height: options.maxSide,
        fit: "inside",
        withoutEnlargement: true,
      });
    const encoded = new Uint8Array(
      await pipeline
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: options.quality, mozjpeg: true })
        .toBuffer(),
    );
    return encoded.length < bytes.length ? encoded : bytes;
  } catch (error) {
    console.error("Could not compress PDF artwork", {
      error: error instanceof Error ? error.name : "Unknown",
    });
    return bytes;
  }
}
async function readForPdf(
  store: ReturnType<typeof storage>,
  key: string,
  pdfFormat: Infer<typeof format>,
): Promise<Uint8Array> {
  if (pdfFormat === "digital") {
    try {
      const view = await store.read(copyKey(key, "view"));
      if (view && view.length > 0) return view;
    } catch {
      // Older books or failed thumbnail jobs may lack a view copy; compress original.
    }
    const original = await store.read(key);
    return compressJpeg(original, { maxSide: sizes.view, quality: 80 });
  }
  const original = await store.read(key);
  return compressJpeg(original, { quality: 90 });
}
export const renderBookPdf = internalAction({
  args: {
    ...workflowScope,
    workflowId: vWorkflowId,
    exportId: v.id("bookExports"),
  },
  handler: async (ctx, a): Promise<void> => {
    const data = await ctx.runQuery(internal.jobs.snapshot, {
      bookId: a.bookId,
      workspaceId: a.workspaceId,
      actorId: a.actorId,
      workflowId: a.workflowId,
      operation: "export",
    });
    if (!data || data.latest?._id !== a.exportId || !data.book.coverKey)
      throw Error("Export unavailable");
    const { book, latest, pages } = data;
    if (latest.status === "ready") return;
    const coverKey = data.book.coverKey;
    const store = storage(a);
    const pdf = await assemble({
      title: book.title,
      aspectRatio: book.aspectRatio,
      bleed: latest.format === "print" ? 9 : 0,
      cover: () => readForPdf(store, coverKey, latest.format),
      pages: pages.map((page) => {
        const key = page.version?.imageKey;
        if (!key || page.version?.tier !== "final")
          throw Error("Missing final");
        return {
          art: () => readForPdf(store, key, latest.format),
          page,
          lowCaptions: page.version.lowCaptions,
        };
      }),
    });
    const pdfKey = exportKey(a, latest);
    await store.put(pdfKey, pdf);
    await ctx.runMutation(internal.exports.complete, {
      ...a,
      pdfKey,
      fileSizeBytes: pdf.length,
    });
  },
});
