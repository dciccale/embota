import { z } from "zod";

export const models = {
  text: "gpt-6-luna",
  draft: "gemini-3.1-flash-lite-image",
  final: "gemini-nano-banana-3",
} as const;
export type Tier = "draft" | "final";
export const ratios = {
  landscape: "4:3",
  portrait: "3:4",
  square: "1:1",
} as const;
export const briefSchema = z.object({
  userPrompt: z.string().trim().min(1).max(24000),
  keepNarration: z.boolean(),
  ageGroup: z.number().int().min(1).max(8),
  language: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  targetPageCount: z.number().int().min(1).max(20),
  aspectRatio: z.enum(["landscape", "square", "portrait"]),
  artStylePreset: z.string().trim().min(1).max(120),
});
export type Brief = z.infer<typeof briefSchema>;
const line = z.string().trim().min(1).max(1000);
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const characterSchema = z.object({
  slug,
  name: line,
  role: z.enum(["protagonist", "supporting", "antagonist"]),
  description: line,
});
export const bibleSchema = z
  .object({
    styleSheet: z.object({
      artStyle: line,
      mood: line,
      palette: z.array(line),
      hexPalette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)),
      world: line,
      renderingNotes: line,
    }),
    characters: z.array(characterSchema).min(1).max(12),
    coverSpec: z.object({
      title: line.max(140),
      subtitle: z.string().max(140),
      imageryPrompt: line,
    }),
  })
  .refine(
    (b) =>
      new Set(b.characters.map((c) => c.slug)).size === b.characters.length,
    "Repeated character ID",
  );
export type Bible = z.infer<typeof bibleSchema>;
export const layouts = [
  "single",
  "split-horizontal",
  "split-vertical",
  "three-panel",
  "grid-four",
] as const;
export const counts = {
  single: 1,
  "split-horizontal": 2,
  "split-vertical": 2,
  "three-panel": 3,
  "grid-four": 4,
};
export const vignetteSchema = z.object({
  vignetteId: line,
  speaker: slug.nullable(),
  bubbleText: z.string().max(180),
  narrationGoal: line,
  imageryPrompt: line,
  charactersPresent: z.array(slug),
  bubblePosition: z.enum(["left", "center", "right"]).nullable(),
});
export const pageSchema = z
  .object({
    pageNumber: z.number().int().positive(),
    layout: z.enum(layouts),
    vignettes: z.array(vignetteSchema),
  })
  .refine(
    (p) => p.vignettes.length === counts[p.layout],
    "Incorrect panel count",
  );
export type Page = z.infer<typeof pageSchema>;
export function storyboardSchema(bible: Bible, count: number) {
  const ids = new Set(bible.characters.map((c) => c.slug));
  return z
    .object({ pages: z.array(pageSchema).length(count) })
    .refine(
      ({ pages }) =>
        pages.every(
          (p, i) =>
            p.pageNumber === i + 1 &&
            new Set(p.vignettes.map((v) => v.vignetteId)).size ===
              p.vignettes.length &&
            p.vignettes.every(
              (v) =>
                v.charactersPresent.every((id) => ids.has(id)) &&
                (!v.speaker || v.charactersPresent.includes(v.speaker)),
            ),
        ),
      "Check page numbers, character IDs and speakers",
    );
}
export function geometry(layout: Page["layout"], index: number) {
  const columns =
    layout === "grid-four" || layout === "split-vertical"
      ? 2
      : layout === "three-panel"
        ? 3
        : 1;
  const rows = counts[layout] / columns;
  return {
    x: (index % columns) / columns,
    y: Math.floor(index / columns) / rows,
    w: 1 / columns,
    h: 1 / rows,
  };
}
export function pagePrompt(page: Page, bible: Bible) {
  const present = new Set(page.vignettes.flatMap((v) => v.charactersPresent));
  return JSON.stringify({
    instructions:
      "Paint one edge-to-edge picture book page. The first reference is the approved character sheet. If another image is provided, use it for composition only. Match the first reference exactly including apparent age, facial features, hair color, proportions and clothing. Never age up children. No writing, letters, captions, speech balloons or symbols. Equal panels in reading order. Horizontal means stacked, vertical means side by side, three means three columns. Leave the top quarter of each panel quiet for added dialogue. Place the speaker below the indicated position.",
    style: bible.styleSheet,
    cast: bible.characters.filter((c) => present.has(c.slug)),
    layout: page.layout,
    scenes: page.vignettes.map(({ bubbleText: _, ...scene }) => scene),
  });
}
export function sheetPrompt(bible: Bible, photoOrder: string[] = []) {
  return (
    "Illustrate a character turnaround sheet on neutral ivory. Front and side poses, consistent proportions and exact colors, no text. Match any supplied reference photos. " +
    JSON.stringify({
      cast: bible.characters,
      photoOrder,
      style: bible.styleSheet,
    })
  );
}
export function coverPrompt(bible: Bible) {
  return (
    "Paint an inviting full bleed book cover. Match apparent age, hair, clothing and proportions in the character sheet. Exclude speech bubbles and dialogue. Paint the exact title and any subtitle prominently in the upper third, preserving accents and punctuation. No other lettering. " +
    JSON.stringify({
      ...bible.coverSpec,
      style: bible.styleSheet,
      cast: bible.characters,
    })
  );
}
export function estimate(
  model: string,
  inputTokens = 0,
  outputTokens = 0,
  imageCount = 0,
) {
  const costMicros =
    model === models.text
      ? Math.ceil(inputTokens * 0.1 + outputTokens * 0.5)
      : imageCount * (model === models.draft ? 15000 : 70000);
  return { model, inputTokens, outputTokens, imageCount, costMicros };
}
