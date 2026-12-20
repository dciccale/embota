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
export const compositions = ["auto", "full-page", "mixed", "comic"] as const;
export const briefSchema = z.object({
  composition: z.enum(compositions).default("auto"),
  userPrompt: z.string().trim().min(1).max(24000),
  keepNarration: z.boolean(),
  ageGroup: z.number().int().min(1).max(8),
  language: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  targetPageCount: z.number().int().min(1).max(20),
  aspectRatio: z.enum(["landscape", "square", "portrait"]),
  artStylePreset: z.string().trim().min(1).max(120),
});
export type Brief = z.infer<typeof briefSchema>;
export const compositionLabels = {
  auto: "Automatic",
  "full-page": "Full-page illustrations",
  mixed: "Mixed vignettes",
  comic: "Comic style",
} satisfies Record<Brief["composition"], string>;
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
  "wide-top",
  "wide-bottom",
  "grid-four",
] as const;
export const counts = {
  single: 1,
  "split-horizontal": 2,
  "split-vertical": 2,
  "three-panel": 3,
  "wide-top": 3,
  "wide-bottom": 3,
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
const storyFidelity =
  "Keep the author's central events, motives, consequences and resolution in order. Preserve who does what and why. Never turn a deliberate choice into an accident. Use gentle, age-appropriate imagery for difficult moments. Add details only where the author leaves room. Give regret, apologies and responses their own beats when the plot calls for them. Show what changes in the final action. If the author asks for a moral or a closing page, reserve space for it and include it explicitly.";

export function narrationPrompt(brief: Brief) {
  return [
    "Write a complete, original, child-safe read-aloud story for the requested age, language and page count. Write only prose.",
    storyFidelity,
    "Open with a concrete sensory hook. Build anticipation through dialogue, sound, and a refrain young listeners can join in. Slow down for the emotional turning point. Let the ending echo an earlier moment. Before finishing, check the story against the original request, including the last scene.",
    JSON.stringify(brief),
  ].join("\n");
}
const pacing = {
  auto: "Choose the best layout for each page. Let the rhythm of the story determine when to change formats.",
  "full-page":
    "Use single on every page. Choose one expressive moment and use page turns for transitions.",
  mixed:
    "Vary the layouts. Combine quiet single images with sequential panels. Use at least two distinct layouts for two or more pages. For a one-page story use multiple panels.",
  comic:
    "Use multiple panels on a strict majority of pages. Break actions and conversations into clear sequential beats, with a large reveal when it counts.",
} satisfies Record<Brief["composition"], string>;

// Apply only to generated plans. A reader can override any page before rendering.
export function compositionIssue(mode: Brief["composition"], pages: Page[]) {
  const multi = pages.filter((p) => p.layout !== "single").length;
  switch (mode) {
    case "auto":
      return;
    case "full-page":
      return multi ? pacing[mode] : undefined;
    case "mixed":
      return multi &&
        (pages.length === 1 || new Set(pages.map((p) => p.layout)).size > 1)
        ? undefined
        : pacing[mode];
    case "comic":
      return multi * 2 > pages.length ? undefined : pacing[mode];
  }
}
export const layoutDescriptions = {
  single: "One full-page illustration",
  "split-horizontal": "Two equal panels stacked top to bottom",
  "split-vertical": "Two equal panels side by side",
  "three-panel": "Three equal vertical columns",
  "wide-top": "One full-width panel above two side by side",
  "wide-bottom": "Two side by side above one full-width panel",
  "grid-four": "Four equal panels in a two by two grid",
} satisfies Record<Page["layout"], string>;
export function storyboardPrompt(
  brief: Brief,
  narration: string,
  bible: Bible,
) {
  return [
    "Storyboard the interior in the requested language, numbered from 1. Read the entire story first. Plan the ending and work back so every important event fits.",
    storyFidelity,
    "Keep the cause of each action clear in both the artwork and the printed text. A listener should understand the story from the captions alone. Do not leave an essential event only in narrationGoal or imageryPrompt.",
    "Preserve the child's experience of the story. Establish the hero's wish, show what goes wrong and why, give reactions room, and let the hero make a choice that earns the ending. Use read-aloud rhythm, dialogue, repetition with a twist and page-turn surprises when appropriate. Keep the resolution on the page.",
    pacing[brief.composition],
    "A single image can hold a quiet moment. Stack two wide shots for before and after, put two speakers side by side, use three panels for escalating attempts, and a four-panel grid for setup, action, result and reaction. Vary only when it serves the story. Each panel advances time or changes viewpoint. Keep visual continuity of cast, props and location between scenes. Never show an outcome before it happens.",
    ...layouts.map(
      (layout) =>
        `${layout} (${counts[layout]}): ${layoutDescriptions[layout]}`,
    ),
    "The layout must have exactly the indicated number of vignettes in reading order. Give each a unique ID and a specific visual moment. The approved character sheet is authoritative. Use character slugs in charactersPresent and speaker. A speaker must be visible. Use null speaker for narration. Put all printed story text in bubbleText, with at most 180 characters per panel. Use a short line for a small panel. Set bubblePosition above the speaker. Only describe art in imageryPrompt, without text, letters or balloons.",
    brief.keepNarration
      ? "Keep the supplied story lines and dialogue verbatim. Exclude stage directions. Split at natural phrase boundaries only. Never split a word. Account for the last line and all key actions before returning."
      : "Write complete, natural sentences. Let the pictures carry visual details and keep the story clear to a child listening without seeing them.",
    JSON.stringify({ brief, narration, bible }),
  ].join("\n");
}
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
  if (layout === "wide-top" || layout === "wide-bottom") {
    const top = layout === "wide-top";
    if (index === (top ? 0 : 2))
      return { x: 0, y: top ? 0 : 0.5, w: 1, h: 0.5 };
    return { x: (index - Number(top)) / 2, y: top ? 0.5 : 0, w: 0.5, h: 0.5 };
  }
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
      "Paint one edge-to-edge picture book page. The first reference is the approved character sheet. If another image is provided, use it for composition only. Match the first reference exactly including apparent age, facial features, hair color, proportions, size, colors and clothing in every panel. Never age up children. No writing, letters, captions or speech balloons. Follow the specified panel arrangement exactly, in reading order left to right then top to bottom. Separate panels with thin cream gutters. Each scene occupies one rectangle, measured in fractions from top left. Do not combine scenes or spill across panels. Draw only the cast listed in each scene. Reserve the upper third of each panel as quiet background for lettering. Keep all faces below it. Place the speaker below the indicated position.",
    style: bible.styleSheet,
    cast: bible.characters.filter((c) => present.has(c.slug)),
    layout: page.layout,
    arrangement: layoutDescriptions[page.layout],
    scenes: page.vignettes.map(({ bubbleText: _, ...scene }, i) => ({
      ...scene,
      rectangle: geometry(page.layout, i),
    })),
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
