import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { illustrate } from "@embota/press/ai";
import {
  bibleSchema,
  briefSchema,
  manuscriptTooLong,
  pagePrompt,
  pageReview,
  sheetPrompt,
  storyboardSchema,
  textLimit,
} from "@embota/world-stories";
import {
  design,
  editPrompt,
  inspect,
  narrate,
  storyboard,
} from "@embota/world-stories/ai";
import { z } from "zod";
import { cover } from "./generate-cover";
import { ASSETS_DIR, art, bytes, json, path, saveArt } from "./paths";

const stages = [
  "narration",
  "style",
  "sheet",
  "storyboard",
  "images",
  "cover",
] as const;
async function read(name: string) {
  const f = Bun.file(path(name));
  return (await f.exists()) ? f.text() : undefined;
}
export async function main(args: string[]) {
  const { values: v, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      age: { type: "string" },
      language: { type: "string" },
      pages: { type: "string" },
      "keep-narration": { type: "boolean" },
      draft: { type: "boolean" },
      page: { type: "string" },
      edit: { type: "string" },
      from: { type: "string" },
      aspect: { type: "string" },
      style: { type: "string" },
      composition: { type: "string" },
    },
  });
  const saved = (await read("prompt.txt"))?.trim();
  const userPrompt =
    positionals.join(" ").trim() ||
    saved ||
    (
      await Bun.file(
        join(
          import.meta.dir,
          "../../../prompts/roque-y-el-taller-de-las-llaves-aventureras.txt",
        ),
      ).text()
    ).trim();
  if (saved && saved !== userPrompt)
    throw Error(
      "Output contains a different story. Set EMBOTA_OUTPUT_DIR to a new directory.",
    );
  const raw = await read("brief.json");
  const old = raw ? briefSchema.parse(JSON.parse(raw)) : undefined;
  if (saved && !old && existsSync(path("outline.json"))) {
    const outline = JSON.parse(await Bun.file(path("outline.json")).text());
    const images = z
      .array(z.object({ pageNumber: z.number().int().positive() }))
      .parse(outline.pages)
      .map((p) => ({ ...p, imagePath: art("page-" + p.pageNumber) }));
    if (Object.keys(v).length || images.some((i) => !i.imagePath))
      throw Error("Legacy book. Use a new directory for v2 generation.");
    await json("images.json", images);
    await json("story-package.json", {
      userPrompt,
      narration: await read("narration.txt"),
      outline,
      style: await Bun.file(path("style.json")).json(),
      images,
    });
    return;
  }
  const brief = briefSchema.parse({
    composition: v.composition ?? old?.composition,
    userPrompt,
    keepNarration:
      v["keep-narration"] ?? old?.keepNarration ?? !positionals.length,
    ageGroup: Number(v.age ?? old?.ageGroup ?? 5),
    targetPageCount: Number(v.pages ?? old?.targetPageCount ?? 10),
    language:
      v.language ?? old?.language ?? (!positionals.length ? "es" : "en"),
    aspectRatio: v.aspect ?? old?.aspectRatio ?? "landscape",
    artStylePreset: v.style ?? old?.artStylePreset ?? "Gouache",
  });
  if (old && JSON.stringify(old) !== JSON.stringify(brief))
    throw Error("Brief changed. Choose a new output directory.");
  if (!old && manuscriptTooLong(brief))
    throw Error(
      `Manuscript too long. These settings hold up to ${textLimit(brief.targetPageCount, brief.composition)} characters. Add --pages, change --composition or omit --keep-narration.`,
    );
  const target =
    v.page === undefined
      ? undefined
      : z.coerce.number().int().min(1).max(brief.targetPageCount).parse(v.page);
  if (v.edit !== undefined && (!target || !v.edit.trim() || v.draft))
    throw Error(
      "--edit requires --page and a non-empty instruction for a final page",
    );
  if (target && (!old || v.from))
    throw Error(
      "--page requires an existing v2 book and cannot be combined with --from",
    );
  const from =
    v.from === undefined
      ? undefined
      : stages.indexOf(z.enum(stages).parse(v.from));
  mkdirSync(ASSETS_DIR, { recursive: true });
  if (!saved) await Bun.write(path("prompt.txt"), userPrompt);
  if (!old) await json("brief.json", brief);
  if (from !== undefined) {
    const files = [
      "narration.txt",
      "style.json",
      art("sheet"),
      "outline.json",
      null,
      art("cover"),
    ];
    if (from <= 4)
      for (let i = 1; i <= brief.targetPageCount; i++)
        files.push(art("page-" + i), art("draft-" + i), "qa-" + i + ".json");
    const folder = path("versions/" + Date.now());
    for (const f of [
      ...files.slice(from),
      "cover-qa.json",
      "images.json",
      "story-package.json",
      "story.pdf",
    ]) {
      if (!f) continue;
      const source = f.includes("/") ? f : path(f);
      if (!existsSync(source)) continue;
      mkdirSync(folder, { recursive: true });
      renameSync(source, join(folder, basename(source)));
    }
  }
  let narration = await read("narration.txt");
  if (!narration) {
    narration = brief.keepNarration
      ? brief.userPrompt
      : (await narrate(brief)).value;
    await Bun.write(path("narration.txt"), narration);
  }
  const style = await read("style.json");
  const bible = style
    ? bibleSchema.parse(JSON.parse(style))
    : (await design(brief, narration)).value;
  if (!style) await json("style.json", bible);
  if (!art("sheet"))
    await saveArt(
      "sheet",
      await illustrate({
        prompt: sheetPrompt(bible),
        tier: "final",
        aspectRatio: "landscape",
      }),
    );
  const sheet = await bytes(art("sheet"));
  const outline = await read("outline.json");
  const pages = outline
    ? storyboardSchema(bible, brief.targetPageCount).parse(JSON.parse(outline))
        .pages
    : (await storyboard(brief, narration, bible)).value;
  if (!outline)
    await json("outline.json", { title: bible.coverSpec.title, pages });
  const tier = v.draft ? "draft" : "final";
  const images = [];
  for (const page of pages) {
    const n = page.pageNumber,
      stem = (v.draft ? "draft-" : "page-") + n;
    let imagePath = art(stem);
    if (!target || target === n) {
      if (!imagePath || target) {
        const prompt = v.edit ? editPrompt(v.edit) : pagePrompt(page, bible);
        const references = v.edit
          ? [await bytes(imagePath ?? art("draft-" + n)), sheet]
          : [sheet];
        const draft = art("draft-" + n);
        if (!target && !v.draft && draft) references.push(await bytes(draft));
        const result = await illustrate({
          tier,
          prompt,
          images: references,
          aspectRatio: brief.aspectRatio,
        });
        if (imagePath)
          await Bun.write(
            path(
              "versions/" +
                stem +
                "-" +
                Date.now() +
                "." +
                imagePath.split(".").pop(),
            ),
            await bytes(imagePath),
          );
        imagePath = await saveArt(stem, result);
        await Bun.write(path("prompt-" + stem + ".txt"), prompt);
        if (!v.draft) rmSync(path("qa-" + n + ".json"), { force: true });
      }
      if (!v.draft && !existsSync(path("qa-" + n + ".json")))
        await json(
          "qa-" + n + ".json",
          await inspect(pageReview(page, bible), [
            sheet,
            await bytes(imagePath),
          ]),
        );
    }
    if (imagePath) images.push({ pageNumber: n, imagePath, tier });
  }
  if (!v.draft && !target) {
    if (!art("cover")) await cover();
    else if (!existsSync(path("cover-qa.json")))
      await json(
        "cover-qa.json",
        await inspect(bible.coverSpec, [sheet, await bytes(art("cover"))]),
      );
  }
  await json("images.json", images);
  await json("story-package.json", {
    userPrompt,
    narration,
    style: bible,
    outline: { pages },
    images,
    cover: art("cover"),
  });
}
if (import.meta.main)
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
