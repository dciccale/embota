import { type AspectRatio, ratios } from "@embota/press";
import { z } from "zod";

export const bookLanguages = {
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português",
  ca: "Català",
} as const;
export type BookLanguage = keyof typeof bookLanguages;
export function isBookLanguage(value: string): value is BookLanguage {
  return Object.keys(bookLanguages).includes(value);
}
export function sameLanguage(a: string, b: string) {
  return a.split("-")[0]?.toLowerCase() === b.split("-")[0]?.toLowerCase();
}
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
const captionLimit = 180;
// The most text a book can print. A full-page illustration holds one caption.
export function textLimit(
  pages: number,
  composition: Brief["composition"] = "auto",
) {
  return pages * captionLimit * (composition === "full-page" ? 1 : 4);
}
// Kept wording cannot be shortened, so it must fit before the book starts.
export function manuscriptTooLong(
  book: Pick<Brief, "keepNarration" | "userPrompt" | "targetPageCount"> &
    Partial<Pick<Brief, "composition">>,
) {
  return (
    book.keepNarration &&
    book.userPrompt.trim().replace(/\s+/g, " ").length >
      textLimit(book.targetPageCount, book.composition)
  );
}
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
// Require a physical design from the Designer, but keep the saved character
// format compatible with existing books and the editor's visual notes.
export const designSchema = bibleSchema.safeExtend({
  characters: z
    .array(
      characterSchema.extend({
        description: line.max(600),
        anatomy: line.max(399),
      }),
    )
    .min(1)
    .max(12),
});
export function assembleDesign(design: z.infer<typeof designSchema>): Bible {
  return {
    ...design,
    characters: design.characters.map(({ anatomy, ...character }) => ({
      ...character,
      description: `${character.description} ${anatomy}`,
    })),
  };
}
// A separate roll call. The Designer sometimes returns only the protagonist.
export const rollCallSchema = z.object({
  characters: z
    .array(z.object({ name: line, castSlug: z.string().nullable() }))
    .max(20),
});
export function missingCast(
  { characters }: Pick<Bible, "characters">,
  rollCall: z.infer<typeof rollCallSchema>,
) {
  const slugs = new Set(characters.map((c) => c.slug));
  return rollCall.characters
    .filter((c) => !c.castSlug || !slugs.has(c.castSlug))
    .map((c) => c.name);
}
export function rollCallPrompt(
  { characters }: Pick<Bible, "characters">,
  narration: string,
  notes = "",
) {
  return [
    "Take a roll call for a picture book. Read the whole manuscript. List every person, animal or object that speaks a line, or that acts in more than one scene, whether or not it has a name. Leave out crowds, scenery, and anyone who is only mentioned. List each character once.",
    "For each one, set castSlug to the slug of the matching cast member. The cast can use a different name for the same character. Set castSlug to null when the cast has no entry for that character. Do not use the entry of a companion or a relative instead.",
    ...(notes ? [notes] : []),
    JSON.stringify({
      cast: characters.map(({ slug, name, description }) => ({
        slug,
        name,
        description,
      })),
      narration,
    }),
  ].join("\n");
}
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
  bubbleText: z.string().max(captionLimit),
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
  "Keep the author's central events, motives, consequences and resolution in order. Preserve who does what and why. Never turn a deliberate choice into an accident. A mistake can be impulsive. Avoid making a sympathetic hero cruel or calculating. Use gentle, age-appropriate imagery for difficult moments. Add details only where the author leaves room. Give regret, apologies and responses their own beats when the plot calls for them. Show what changes in the final action. If the author asks for a moral or a closing page, reserve space for it and include it explicitly.";

export type PageNote = { caption: string; scene: string };
// Requirements that the author wrote outside the story itself.
export function authorNotes({
  title,
  pages = [],
}: {
  title?: string;
  pages?: PageNote[];
}) {
  const notes = pages.flatMap((p, i) => {
    const openingCaption = p.caption.trim() || undefined;
    const illustration = p.scene.trim() || undefined;
    return openingCaption || illustration
      ? [{ page: i + 1, openingCaption, illustration }]
      : [];
  });
  if (!title?.trim() && !notes.length) return "";
  return (
    "The author also supplied a title or page notes. Treat them as requirements. Use a supplied title exactly as written and make the story suit it. Keep each noted moment on its page. An opening caption is printed word for word at the start of its page, so make the rest of that page follow from it. Never mention the notes in the story. " +
    JSON.stringify({ title: title?.trim() || undefined, pages: notes })
  );
}
// The author's opening captions replace whatever the storyboard put there.
export function placeCaptions(pages: Page[], plan: PageNote[] = []): Page[] {
  return pages.map((page) => {
    const bubbleText = plan[page.pageNumber - 1]?.caption.trim();
    return bubbleText
      ? {
          ...page,
          vignettes: page.vignettes.map((v, i) =>
            i ? v : { ...v, bubbleText },
          ),
        }
      : page;
  });
}
// Ignore case, punctuation and line breaks. Only the words must survive.
// Opening marks such as « and ¡ belong to the word that follows them.
function words(text: string) {
  return Array.from(
    text.matchAll(/[^\s\p{L}\p{M}\p{N}]*([\p{L}\p{M}\p{N}]+)/gu),
    ({ 1: word = "", index: start }) => ({
      word: word.normalize("NFC").toLowerCase(),
      start,
    }),
  );
}
type Word = ReturnType<typeof words>[number];
// Find the words that are in only one of the two texts, using their longest common sequence.
function difference(a: Word[], b: Word[]) {
  const width = b.length + 1;
  const common = new Uint16Array((a.length + 1) * width);
  const at = (i: number, j: number) => common[i * width + j] ?? 0;
  const same = (i: number, j: number) => a[i]?.word === b[j]?.word;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i * width + j] = same(i, j)
        ? at(i + 1, j + 1) + 1
        : Math.max(at(i + 1, j), at(i, j + 1));
  const missing: number[] = [];
  const added: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length)
    if (i < a.length && j < b.length && same(i, j)) {
      i++;
      j++;
    } else if (j === b.length || (i < a.length && at(i + 1, j) >= at(i, j + 1)))
      missing.push(i++);
    else added.push(j++);
  return { missing, added };
}
// Quote consecutive words together, as the author wrote them.
function passages(text: string, list: Word[], found: number[]) {
  const result: string[] = [];
  let first = 0;
  for (const [n, index] of found.entries()) {
    if (found[n + 1] === index + 1) continue;
    result.push(
      text
        .slice(list[found[first] ?? index]?.start, list[index + 1]?.start)
        .trim(),
    );
    first = n + 1;
  }
  return result;
}
// Compare the printed captions with a manuscript that the author wants to keep.
export function wordingChanges(
  manuscript: string,
  pages: Page[],
  plan: PageNote[] = [],
) {
  const source = words(manuscript);
  const line = (list: Word[]) => ` ${list.map((w) => w.word).join(" ")} `;
  const story = line(source);
  const printed = placeCaptions(pages, plan)
    .flatMap((page) =>
      page.vignettes.flatMap((v, i) => {
        // The author can also add an opening caption that the manuscript does not have.
        const extra =
          !i &&
          plan[page.pageNumber - 1]?.caption.trim() &&
          !story.includes(line(words(v.bubbleText)));
        return extra ? [] : [v.bubbleText];
      }),
    )
    .join("\n");
  const captions = words(printed);
  const { missing, added } = difference(source, captions);
  return {
    count: missing.length + added.length,
    missing: passages(manuscript, source, missing),
    added: passages(printed, captions, added),
  };
}
export function narrationPrompt(brief: Brief, notes = "") {
  return [
    "Write a complete, original, child-safe read-aloud story for the requested age, language and page count. First identify the author's non-negotiable events and the final action that pays them off. Set moralRequested only for an explicitly requested moral, and closingRequested for a requested ending page or end marker. Then write the complete prose draft. Plain text, no markup.",
    storyFidelity,
    "Write for a child listening aloud. Ground relationships in shared habits. Where a friendship is tested, make us care about it first. For ages four to six, a typical read-aloud page can have 35 to 65 words with much shorter beats for surprises. Give even a silly character a tender moment. Use playful fairy-tale action, never a threatening speech. Avoid moral lectures, confessions that spell out the plot or adult phrases in dialogue. Open with a concrete sensory hook. Build anticipation through dialogue, sound, and a refrain young listeners can join in. Slow down for the emotional turning point. Let the ending echo an earlier moment. Before finishing, check the story against the original request, including the last scene.",
    ...(notes ? [notes] : []),
    JSON.stringify(brief),
  ].join("\n");
}
export const draftSchema = z.object({
  essentialEvents: z.array(line),
  payoff: line,
  moralRequested: z.boolean(),
  closingRequested: z.boolean(),
  prose: z.string().trim().min(1).max(32000),
});
type Draft = z.infer<typeof draftSchema>;
export function manuscriptPrompt(brief: Brief, draft: Draft, notes = "") {
  return [
    "You are the final picture-book editor. Read the brief and draft aloud in your head. Return the revised story in the requested language, one string per interior page, in order. Separate lines inside each page with single newlines. No page numbers, headings, editorial notes or illustration instructions.",
    storyFidelity,
    "Compare the draft to the original request first. Restore any missing plot point. Keep the strongest original details and dialogue. Give the protagonist a specific desire and a meaningful choice. Turn explanations of feelings into a pause, a sound that disappears, a small gesture or something a child can see. Let the characters affected speak for themselves. Let a changed decision resolve the conflict before any lesson. Bring back an early detail with a different meaning. Earn the last line.",
    "Read for rhythm, breath, page turns and humour. Trade repeated sentence shapes for a refrain with a payoff. Keep the language natural for this child's age. Vary short pages with fuller scenes. Never introduce new peril at the end. Give returning friends names, distinctive habits and real dialogue. Replace adult teaching language, threats, promises about abstract concepts and speeches explaining the lesson with words a child would actually say. Let a recurring object or joke connect the opening and closing. Use the last page for a satisfying closing image. For a requested moral, finish the action by the penultimate page, then include a short, concrete moral in the narrator's voice (one or two lines), and a localized 'The End' on its own final line.",
    `Write exactly ${brief.targetPageCount - 1} pages in pages. Write the last page separately in closingPage. For a one-page story put the whole story in closingPage. Never truncate the story at the page limit. Plain text only. Use moral and endMark only when requested. Otherwise set them to null. Never repeat those lines in closingPage.`,
    ...(notes ? [notes] : []),
    JSON.stringify({ brief, draft }),
  ].join("\n");
}

export function manuscriptSchema(
  count: number,
  draft: Pick<Draft, "moralRequested" | "closingRequested">,
) {
  const page = z.string().trim().min(1).max(1500);
  return z.object({
    pages: z.array(page).length(count - 1),
    closingPage: page,
    moral: draft.moralRequested ? line.max(125) : z.null(),
    endMark: draft.closingRequested ? line.max(30) : z.null(),
  });
}

export function assembleManuscript(
  output: z.infer<ReturnType<typeof manuscriptSchema>>,
) {
  const closing = [output.closingPage, output.moral, output.endMark]
    .filter(Boolean)
    .join("\n");
  return [...output.pages, closing]
    .map((page) => page.replace(/\n\s*\n/g, "\n").replaceAll("**", ""))
    .join("\n\n");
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
    ...(brief.keepNarration
      ? []
      : [
          "When the manuscript has one paragraph per page, preserve those page turns. Adapt each paragraph to crisp, expressive picture-book captions. Introduce named characters through narration before they speak. Alternate narration and dialogue. Narrate visible actions instead of making characters explain what they are doing or what they already know. Use natural dialogue for requests, surprises, jokes and emotion. Choose the most memorable spoken words. Keep vital causes, apologies, replies and closing lines audible. Preserve any explicit moral and end marker verbatim on the final page. Use plain text, no Markdown. Leave the full prose in the manuscript. Aim for one short breath per panel. Prefer 3 to 10 words per small panel, up to 20 words for a full-page scene. Keep a closing image and moral together on one full page when possible. Save extra detail for the manuscript.",
        ]),
    "A single image can hold a quiet moment. Stack two wide shots for before and after, put two speakers side by side, use three panels for escalating attempts, and a four-panel grid for setup, action, result and reaction. Vary only when it serves the story. Each panel advances time or changes viewpoint. Keep visual continuity of cast, props and location between scenes. Never show an outcome before it happens.",
    ...layouts.map(
      (layout) =>
        `${layout} (${counts[layout]}): ${layoutDescriptions[layout]}`,
    ),
    "The layout must have exactly the indicated number of vignettes in reading order. Give each a unique ID and a specific visual moment. The approved character sheet is authoritative. Use character slugs in charactersPresent and speaker. A speaker must be visible. Use null speaker for narration. Put all printed story text in bubbleText, with at most 180 characters per panel. Use a short line for a small panel. Set bubblePosition above the speaker. In each imageryPrompt pair each name or family role with its physical identity from the cast. Describe actions possible for that body. Only describe art, without text, letters or balloons.",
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
// Check only the shape here. An unknown character is corrected instead of stopping the book.
export function boardSchema(count: number) {
  return z.object({ pages: z.array(pageSchema).length(count) });
}
export function unknownCast(bible: Bible, pages: Page[]) {
  const ids = new Set(bible.characters.map((c) => c.slug));
  const used = pages.flatMap((p) =>
    p.vignettes.flatMap((v) => [
      ...v.charactersPresent,
      ...(v.speaker ? [v.speaker] : []),
    ]),
  );
  return [...new Set(used)].filter((id) => !ids.has(id));
}
// Make a board safe to save. Words of a speaker outside the cast become narration.
export function fitCast(bible: Bible, pages: Page[]): Page[] {
  const ids = new Set(bible.characters.map((c) => c.slug));
  return pages.map((page) => {
    const unique =
      new Set(page.vignettes.map((v) => v.vignetteId)).size ===
      page.vignettes.length;
    return {
      ...page,
      vignettes: page.vignettes.map((v, i) => {
        const speaker = v.speaker && ids.has(v.speaker) ? v.speaker : null;
        const present = v.charactersPresent.filter((id) => ids.has(id));
        return {
          ...v,
          vignetteId: unique ? v.vignetteId : `${page.pageNumber}-${i + 1}`,
          speaker,
          bubblePosition: v.speaker && !speaker ? null : v.bubblePosition,
          charactersPresent:
            speaker && !present.includes(speaker)
              ? [...present, speaker]
              : present,
        };
      }),
    };
  });
}
export function applyRevisions(
  brief: Brief,
  bible: Bible,
  pages: Page[],
  edits: Page[],
) {
  if (brief.keepNarration || !edits.length) return pages;
  const byPage = new Map(
    fitCast(bible, edits).map((p) => [p.pageNumber, p] as const),
  );
  if (
    byPage.size !== edits.length ||
    edits.some((p) => !pages[p.pageNumber - 1])
  )
    return pages;
  const result = storyboardSchema(bible, brief.targetPageCount).safeParse({
    pages: pages.map((p) => byPage.get(p.pageNumber) ?? p),
  });
  if (
    !result.success ||
    (compositionIssue(brief.composition, result.data.pages) &&
      !compositionIssue(brief.composition, pages))
  )
    return pages;
  return result.data.pages;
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
const characterAnatomy =
  "Follow each character’s own design and any author overrides independently. Keep the specified number, location and attachment of eyes, limbs and other features across views and poses. Draw eyes only where specified. Never turn unrelated markings or parts into additional eyes. Preserve unusual or absent features. Allow parts to be hidden by perspective. Express gestures with existing parts. Change anatomy only for an explicit transformation in the story.";

export function pagePrompt(
  page: Page,
  bible: Bible,
  previousIssues?: string[],
) {
  // Avoid feeding any quoted misprinted text back to the illustrator.
  const corrections = new Set(
    previousIssues?.map((issue) =>
      issue.startsWith("lettering:")
        ? "Keep the entire picture free of lettering, including the sky and margins."
        : issue,
    ),
  );
  return JSON.stringify({
    instructions: [
      "Paint one edge-to-edge picture book illustration. Output artwork only. No writing, letters, labels, signatures, captions or speech balloons. Ignore lettering on any reference image. All names and scene descriptions are for visual identification only.",
      "The first reference is the approved character sheet. If another image is provided, use it for composition only. Draw only the cast listed in each scene. Match each character to the sheet in every panel. Keep the same species or object type, body shape, size, colors, face, age, hair and clothing. Family roles and gestures never imply a human body. Adapt poses, buildings and props to the characters. Never age up children.",
      characterAnatomy,
      "Follow the specified panel arrangement exactly, in reading order left to right then top to bottom. Separate panels with thin cream gutters. Each scene occupies one rectangle, measured in fractions from top left. Do not combine scenes or spill across panels. Paint the upper third of each panel as uninterrupted, quiet scenery. Keep all faces below it.",
    ].join(" "),
    style: bible.styleSheet,
    previousMistakesToAvoid: corrections.size ? [...corrections] : undefined,
    layout: page.layout,
    arrangement: layoutDescriptions[page.layout],
    scenes: page.vignettes.map((scene, i) => ({
      vignetteId: scene.vignetteId,
      imageryPrompt: scene.imageryPrompt,
      cast: bible.characters
        .filter((c) => scene.charactersPresent.includes(c.slug))
        .map((c) =>
          c.slug === scene.speaker && scene.bubblePosition
            ? { ...c, horizontalPosition: scene.bubblePosition }
            : c,
        ),
      rectangle: geometry(page.layout, i),
    })),
  });
}
export function pageReview(page: Page, bible: Bible) {
  return {
    textFree: true,
    spec: pagePrompt(page, bible),
    captions: page.vignettes.map((v) => v.bubbleText),
  };
}

export function sheetPrompt(bible: Bible, photoOrder: string[] = []) {
  return (
    "Illustrate a character turnaround sheet on neutral ivory. Front and side poses, consistent proportions and exact colors, no labels or text. Match any supplied reference photos. " +
    characterAnatomy +
    " " +
    JSON.stringify({
      cast: bible.characters,
      photoOrder,
      style: bible.styleSheet,
    })
  );
}
const shapes = {
  landscape: "wide landscape",
  portrait: "tall portrait",
  square: "square",
} satisfies Record<AspectRatio, string>;
export function coverPrompt(bible: Bible, aspectRatio: AspectRatio) {
  return (
    `Paint one inviting ${shapes[aspectRatio]} illustration (${ratios[aspectRatio]}) for the front of a picture book. The scene fills the entire canvas and continues past all four edges. Never paint a picture of a book, a page inside the canvas, a frame, a border or blank side margins. Keep every face completely below the lettering. Match apparent age, hair, clothing and proportions in the character sheet. Exclude speech bubbles and dialogue. Paint the exact title and any subtitle prominently in the upper third, preserving accents and punctuation. No other lettering. ` +
    characterAnatomy +
    " " +
    JSON.stringify({
      ...bible.coverSpec,
      style: bible.styleSheet,
      cast: bible.characters,
    })
  );
}
export type TranslatableBook = {
  sourceLanguage: string;
  targetLanguage: BookLanguage;
  ageGroup: number;
  title: string;
  subtitle: string;
  narration?: string;
  characters: Pick<Bible["characters"][number], "slug" | "name" | "role">[];
  pages: Pick<Page, "pageNumber" | "layout" | "vignettes">[];
};
export const translationRawSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  narration: z.string().nullable(),
  pages: z.array(
    z.object({
      pageNumber: z.number().int(),
      captions: z.array(
        z.object({
          vignetteId: z.string(),
          bubbleText: z.string(),
        }),
      ),
    }),
  ),
});
export type RawTranslation = z.infer<typeof translationRawSchema>;
export type BookTranslation = {
  title: string;
  subtitle: string;
  narration?: string;
  pages: {
    pageNumber: number;
    captions: { vignetteId: string; bubbleText: string }[];
  }[];
};
export function translationPrompt(book: TranslatableBook) {
  const target = bookLanguages[book.targetLanguage];
  return [
    `Translate this children's picture book into natural, idiomatic ${target} (${book.targetLanguage}) for a child aged ${book.ageGroup}.`,
    "Translate the title, any subtitle, any narration manuscript and every non-empty panel caption so the book reads naturally aloud with the same warmth, rhythm, humour and story meaning.",
    "Keep proper character names intact unless there is a clear everyday family or generic title (such as Mom, Dad, Grandpa, Grandma). Keep sound effects playful and natural in the target language. Use natural punctuation for the target language. Plain text only, no Markdown or notes.",
    `Keep the title and subtitle at most 140 characters each. If the source subtitle is empty, return an empty string "". If narration is null, return null. Keep every pageNumber and vignetteId exact and in order. Every silent panel with empty bubbleText must stay "". Every non-empty caption must be non-empty, at most ${captionLimit} characters, and close to the source length so it fits neatly in its panel.`,
    JSON.stringify({
      sourceLanguage: book.sourceLanguage,
      targetLanguage: book.targetLanguage,
      targetLanguageName: target,
      ageGroup: book.ageGroup,
      title: book.title,
      subtitle: book.subtitle,
      narration: book.narration ?? null,
      characters: book.characters.map(({ slug, name, role }) => ({
        slug,
        name,
        role,
      })),
      pages: book.pages.map((p) => ({
        pageNumber: p.pageNumber,
        layout: p.layout,
        captions: p.vignettes.map((v) => ({
          vignetteId: v.vignetteId,
          speaker: v.speaker,
          bubbleText: v.bubbleText,
        })),
      })),
    }),
  ].join("\n");
}
export function checkTranslation(
  book: Pick<TranslatableBook, "subtitle" | "narration" | "pages">,
  raw: RawTranslation,
): { value: BookTranslation } | { issues: string[] } {
  const issues: string[] = [];
  const title = raw.title.trim();
  const subtitle = raw.subtitle.trim();
  const narration = raw.narration?.trim() || undefined;
  if (!title || title.length > 140)
    issues.push(`Title must be 1 to 140 characters (got ${title.length}).`);
  if (book.subtitle.trim()) {
    if (!subtitle || subtitle.length > 140)
      issues.push(
        `Subtitle must be 1 to 140 characters (got ${subtitle.length}).`,
      );
  } else if (subtitle) {
    issues.push('Source subtitle is empty, so subtitle must be "".');
  }
  if (book.narration?.trim()) {
    if (!narration || narration.length > 32000)
      issues.push("Narration must be 1 to 32,000 characters.");
  } else if (narration) {
    issues.push("Source narration is absent, so narration must be null.");
  }
  if (raw.pages.length !== book.pages.length) {
    issues.push(
      `Expected ${book.pages.length} pages, got ${raw.pages.length}.`,
    );
    return { issues };
  }
  const normalizedPages: BookTranslation["pages"] = [];
  for (const [i, source] of book.pages.entries()) {
    const translated = raw.pages[i];
    if (!translated || translated.pageNumber !== source.pageNumber) {
      issues.push(`Page ${i + 1} must have pageNumber ${source.pageNumber}.`);
      continue;
    }
    if (translated.captions.length !== source.vignettes.length) {
      issues.push(
        `Page ${source.pageNumber} must have ${source.vignettes.length} captions (got ${translated.captions.length}).`,
      );
      continue;
    }
    const captions: { vignetteId: string; bubbleText: string }[] = [];
    for (const [j, panel] of source.vignettes.entries()) {
      const item = translated.captions[j];
      if (!item || item.vignetteId !== panel.vignetteId) {
        issues.push(
          `Page ${source.pageNumber} panel ${j + 1} must have vignetteId "${panel.vignetteId}".`,
        );
        continue;
      }
      const text = item.bubbleText.trim();
      const sourceHasText = panel.bubbleText.trim().length > 0;
      if (sourceHasText && !text) {
        issues.push(
          `Page ${source.pageNumber} (${panel.vignetteId}) cannot be empty.`,
        );
      } else if (!sourceHasText && text) {
        issues.push(
          `Page ${source.pageNumber} (${panel.vignetteId}) is silent and must stay "".`,
        );
      } else if (text.length > captionLimit) {
        issues.push(
          `Page ${source.pageNumber} (${panel.vignetteId}) is ${text.length} characters; shorten it to at most ${captionLimit}.`,
        );
      }
      captions.push({ vignetteId: panel.vignetteId, bubbleText: text });
    }
    normalizedPages.push({ pageNumber: source.pageNumber, captions });
  }
  if (issues.length) return { issues };
  return {
    value: {
      title,
      subtitle: book.subtitle.trim() ? subtitle : "",
      narration: book.narration?.trim() ? narration : undefined,
      pages: normalizedPages,
    },
  };
}
