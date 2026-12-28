import { expect, spyOn, test } from "bun:test";
import { estimate, models } from "@embota/press";
import { PDFDocument, PDFPage } from "pdf-lib";
import { narrate } from "./ai";
import {
  applyRevisions,
  assembleDesign,
  assembleManuscript,
  authorNotes,
  bibleSchema,
  bookLanguages,
  briefSchema,
  checkTranslation,
  compositionIssue,
  counts,
  coverPrompt,
  designSchema,
  geometry,
  isBookLanguage,
  layouts,
  manuscriptSchema,
  manuscriptTooLong,
  narrationPrompt,
  pagePrompt,
  pageReview,
  pageSchema,
  sameLanguage,
  sheetPrompt,
  storyboardPrompt,
  storyboardSchema,
  translationPrompt,
} from "./index";
import { captionAreas, renderBookPdf } from "./pdf";

const panel = {
  vignetteId: "1a",
  speaker: "roque",
  bubbleText: "¡Aquí estoy! ¿Y tú?",
  charactersPresent: ["roque"],
  narrationGoal: "Open the chest",
  imageryPrompt: "A boy holds a key",
  bubblePosition: "center",
};
const page = pageSchema.parse({
  pageNumber: 1,
  layout: "single",
  vignettes: [panel],
});
const bible = bibleSchema.parse({
  styleSheet: {
    artStyle: "ink",
    mood: "warm",
    palette: ["gold"],
    hexPalette: ["#ffffff"],
    world: "shop",
    renderingNotes: "flat",
  },
  coverSpec: { title: "Roque", subtitle: "", imageryPrompt: "open" },
  characters: [
    {
      slug: "roque",
      name: "Roque",
      role: "protagonist",
      description: "blond toddler",
    },
    { slug: "marti", name: "Marti", role: "supporting", description: "hammer" },
  ],
});
test("each layout has an exact panel count", () => {
  for (const layout of layouts)
    for (let n = 0; n < 6; n++)
      expect(
        pageSchema.safeParse({
          ...page,
          layout,
          vignettes: Array(n).fill(panel),
        }).success,
      ).toBe(n === counts[layout]);
});
test("art and lettering use the same non-overlapping rectangles in reading order", () => {
  for (const layout of layouts) {
    const vignettes = Array.from({ length: counts[layout] }, (_, i) => ({
      ...page.vignettes[0],
      vignetteId: String(i),
    }));
    const spec = pageSchema.parse({ ...page, layout, vignettes });
    const prompt = JSON.parse(pagePrompt(spec, bible));
    const boxes = vignettes.map((_, i) => geometry(layout, i));
    expect(boxes.reduce((area, b) => area + b.w * b.h, 0)).toBeCloseTo(1);
    for (const [i, box] of boxes.entries()) {
      expect(prompt.scenes[i].rectangle).toEqual(box);
      expect(box.x + box.w).toBeLessThanOrEqual(1);
      expect(box.y + box.h).toBeLessThanOrEqual(1);
      for (const earlier of boxes.slice(0, i)) {
        expect(
          earlier.x + earlier.w <= box.x || earlier.y + earlier.h <= box.y,
        ).toBe(true);
      }
    }
  }
  expect(geometry("wide-top", 0)).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
  expect(geometry("wide-bottom", 2)).toEqual({ x: 0, y: 0.5, w: 1, h: 0.5 });
});
test("composition preferences guide generation without restricting manual choices", () => {
  const original = briefSchema.parse({
    userPrompt: "A story",
    keepNarration: true,
    ageGroup: 4,
    language: "en",
    targetPageCount: 2,
    aspectRatio: "landscape",
    artStylePreset: "Ink",
  });
  expect(original.composition).toBe("auto");
  expect(briefSchema.shape.composition.safeParse("random").success).toBe(false);
  const split = pageSchema.parse({
    ...page,
    pageNumber: 2,
    layout: "split-vertical",
    vignettes: [panel, { ...panel, vignetteId: "1b" }],
  });
  expect(compositionIssue("auto", [page, page])).toBeUndefined();
  expect(compositionIssue("mixed", [page, page])).toBeTruthy();
  expect(compositionIssue("mixed", [split])).toBeUndefined();
  expect(compositionIssue("mixed", [page, split])).toBeUndefined();
  expect(compositionIssue("comic", [page, split])).toBeTruthy();
  expect(compositionIssue("comic", [page, split, split])).toBeUndefined();
  expect(compositionIssue("full-page", [page])).toBeUndefined();
  expect(compositionIssue("full-page", [page, split])).toBeTruthy();
  expect(
    storyboardSchema(bible, 2).safeParse({ pages: [page, split] }).success,
  ).toBe(true);
  const prompt = storyboardPrompt(
    { ...original, composition: "mixed" },
    "A story",
    bible,
  );
  expect(prompt).toContain("Vary the layouts");
  expect(prompt).toContain("wide-top (3)");
  expect(prompt).toContain("Never split a word");
});
test("the narrator and storyboard retain the author's cause and ending", () => {
  const brief = briefSchema.parse({
    userPrompt:
      "A hungry dragon eats his neighbours, asks forgiveness and helps them escape. End with a moral.",
    keepNarration: false,
    ageGroup: 5,
    language: "en",
    targetPageCount: 16,
    aspectRatio: "landscape",
    artStylePreset: "Gouache",
  });
  const prose = "He wanted one more bite. He gobbled up the baker.";
  const plan = storyboardPrompt(brief, prose, bible);
  for (const prompt of [narrationPrompt(brief), plan]) {
    expect(prompt).toContain(brief.userPrompt);
    expect(prompt).toContain("Never turn a deliberate choice into an accident");
    expect(prompt).toContain("moral or a closing page");
  }
  expect(plan).toContain(prose);
  expect(plan).toContain("understand the story from the captions alone");
});
test("the manuscript reserves its closing page and enforces a requested moral", () => {
  const schema = manuscriptSchema(2, {
    moralRequested: true,
    closingRequested: true,
  });
  const ending = {
    pages: ["**Crash!**\n\nOh no!"],
    closingPage: "We rebuilt it.",
    moral: "Help a friend.",
    endMark: "The End",
  };
  expect(assembleManuscript(schema.parse(ending))).toBe(
    "Crash!\nOh no!\n\nWe rebuilt it.\nHelp a friend.\nThe End",
  );
  for (const change of [
    { pages: [] },
    { closingPage: "" },
    { moral: null },
    { endMark: null },
  ]) {
    expect(schema.safeParse({ ...ending, ...change }).success).toBe(false);
  }
  expect(
    assembleManuscript(
      manuscriptSchema(1, {
        moralRequested: false,
        closingRequested: false,
      }).parse({
        pages: [],
        closingPage: "One page.",
        moral: null,
        endMark: null,
      }),
    ),
  ).toBe("One page.");
});
test("editor preserves supplied text and only commits a complete valid set of storyboard changes", async () => {
  const brief = briefSchema.parse({
    userPrompt: "Keep every word.",
    keepNarration: true,
    language: "en",
    ageGroup: 5,
    artStylePreset: "Ink",
    composition: "full-page",
    targetPageCount: 1,
    aspectRatio: "square",
  });
  expect(await narrate(brief)).toEqual({
    value: brief.userPrompt,
    usage: estimate(models.text),
  });
  const [first] = page.vignettes;
  if (!first) throw Error("Missing test panel");
  const edited = {
    ...page,
    vignettes: [{ ...first, bubbleText: "Revised" }],
  };
  expect(applyRevisions(brief, bible, [page], [edited])).toEqual([page]);
  const generated = { ...brief, keepNarration: false };
  expect(applyRevisions(generated, bible, [page], [edited])).toEqual([edited]);
  for (const edits of [
    [edited, edited],
    [{ ...edited, pageNumber: 2 }],
    [{ ...edited, vignettes: [] }],
    [
      {
        ...edited,
        layout: "split-horizontal" as const,
        vignettes: [panel, { ...panel, vignetteId: "1b" }].map((v) => ({
          ...first,
          vignetteId: v.vignetteId,
        })),
      },
    ],
  ]) {
    expect(applyRevisions(generated, bible, [page], edits)).toEqual([page]);
  }
  const spec = pageReview(edited, bible);
  expect(spec.captions).toEqual(["Revised"]);
  expect(spec.spec).not.toContain("Revised");
});
test("page order, character IDs and speaker presence are mandatory", () => {
  const board = storyboardSchema(bible, 1);
  for (const p of [
    { ...page, pageNumber: 2 },
    { ...page, vignettes: [{ ...panel, charactersPresent: [] }] },
    { ...page, vignettes: [{ ...panel, charactersPresent: ["roque", "new"] }] },
  ])
    expect(board.safeParse({ pages: [p] }).success).toBe(false);
  expect(board.parse({ pages: [page] }).pages).toEqual([page]);
  const prompt = pagePrompt(page, bible);
  expect(prompt).toContain("blond toddler");
  expect(prompt).not.toContain("hammer");
  expect(prompt).not.toContain(panel.bubbleText);
});
test("the illustrator gets the exact physical cast in every panel, including family roles", () => {
  const mother = {
    slug: "mama",
    name: "Mamá",
    role: "supporting" as const,
    description: "A green truck with cream bumpers",
  };
  const scene = {
    ...panel,
    charactersPresent: ["mama"],
    speaker: "mama",
    imageryPrompt: "Mamá sonríe desde la puerta.",
  };
  const spec = pageSchema.parse({
    pageNumber: 1,
    layout: "split-vertical",
    vignettes: [
      { ...scene, charactersPresent: ["roque", "mama"] },
      { ...scene, vignetteId: "1b" },
    ],
  });
  const prompt = JSON.parse(
    pagePrompt(spec, { ...bible, characters: [...bible.characters, mother] }),
  );
  const positionedMother = { ...mother, horizontalPosition: "center" };
  expect(prompt.scenes[0].cast).toEqual([
    bible.characters[0],
    positionedMother,
  ]);
  expect(prompt.scenes[1].cast).toEqual([positionedMother]);
  expect(prompt.scenes[1].bubbleText).toBeUndefined();
});
test("the Designer supplies anatomy per character without changing saved books", () => {
  const spider = {
    slug: "silk",
    name: "Silk",
    role: "protagonist",
    description: "A purple spider.",
    anatomy:
      "Eight eyes in two rows. Eight legs attached to the front body segment.",
  };
  const truck = {
    slug: "mama",
    name: "Mamá",
    role: "supporting",
    description: "A green truck.",
    anatomy: "Two eyes on the windshield only. Plain headlights.",
  };
  expect(designSchema.safeParse(bible).success).toBe(false);
  expect(bibleSchema.parse(bible)).toEqual(bible);
  const cast = assembleDesign(
    designSchema.parse({
      ...bible,
      characters: [spider, truck],
    }),
  );
  expect(bibleSchema.parse(cast)).toEqual(cast);
  const scene = pageSchema.parse({
    ...page,
    vignettes: [
      {
        ...panel,
        speaker: "silk",
        charactersPresent: ["silk", "mama"],
        imageryPrompt: "Silk greets Mamá.",
      },
    ],
  });
  const prompt = JSON.parse(pagePrompt(scene, cast));
  expect(
    prompt.scenes[0].cast.map((c: { description: string }) => c.description),
  ).toEqual([
    `${spider.description} ${spider.anatomy}`,
    `${truck.description} ${truck.anatomy}`,
  ]);
  for (const spec of [
    sheetPrompt(cast),
    coverPrompt(cast, "landscape"),
    pageReview(scene, cast).spec,
  ]) {
    expect(spec).toContain(spider.anatomy);
    expect(spec).toContain(truck.anatomy);
  }
  const solo = { ...cast, characters: cast.characters.slice(0, 1) };
  const soloPage = pageSchema.parse({
    ...scene,
    vignettes: [
      {
        ...scene.vignettes[0],
        charactersPresent: ["silk"],
        imageryPrompt: "Silk dances.",
      },
    ],
  });
  for (const spec of [
    sheetPrompt(solo),
    coverPrompt(solo, "square"),
    pagePrompt(soloPage, solo),
  ]) {
    expect(spec).toContain(spider.anatomy);
    expect(spec).not.toMatch(/two eyes|windshield|headlights/i);
  }
});
test("the art prompt excludes lettering, editorial notes and quoted text from rejected images", () => {
  const prompt = pagePrompt(page, bible, [
    "lettering: Panel 1 shows a signature —narentruck",
    "lettering: Panel 2 contains unexpected letters",
    "identity: Remove duplicate eyes",
  ]);
  expect(prompt).not.toContain("—narentruck");
  expect(prompt).not.toContain(panel.narrationGoal);
  expect(prompt).not.toContain(panel.bubbleText);
  const spec = JSON.parse(prompt);
  expect(spec.scenes[0].speaker).toBeUndefined();
  expect(spec.scenes[0].bubblePosition).toBeUndefined();
  expect(spec.scenes[0].imageryPrompt).toBe(panel.imageryPrompt);
  expect(spec.previousMistakesToAvoid).toEqual([
    expect.stringContaining("free of lettering"),
    "identity: Remove duplicate eyes",
  ]);
});
test("stories are for children up to eight", () => {
  expect(briefSchema.shape.ageGroup.safeParse(9).success).toBe(false);
});
test("Spanish vector text, covers, metadata, bleed and order", async () => {
  const art = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const order: number[] = [];
  const load = async (n: number) => {
    order.push(n);
    return art;
  };
  const pdf = await PDFDocument.load(
    await renderBookPdf({
      title: "Llavín",
      aspectRatio: "square",
      cover: () => load(1),
      pages: [{ art: () => load(2), page }],
      backCover: () => load(3),
      bleed: 9,
    }),
  );
  expect(pdf.getTitle()).toBe("Llavín");
  expect(pdf.getPageCount()).toBe(3);
  expect(order).toEqual([1, 2, 3]);
  expect(pdf.getPage(1).getTrimBox()).toEqual({
    x: 9,
    y: 9,
    width: 612,
    height: 612,
  });
  expect(pdf.getPage(0).getWidth()).toBe(630);
});
test("each caption has a place at the top and at the bottom of its panel", async () => {
  const [vignette] = page.vignettes;
  if (!vignette) throw Error("Missing panel");
  const areas = await captionAreas(
    {
      ...page,
      layout: "split-horizontal",
      vignettes: [
        { ...vignette, bubbleText: "" },
        { ...vignette, bubbleText: "Good night, moon." },
      ],
    },
    "landscape",
  );
  expect(areas.map((a) => a.panel)).toEqual([1]);
  const [area] = areas;
  if (!area) throw Error("Missing area");
  const { high, low } = area;
  // Panel 2 is the lower half of the picture.
  expect(high.y).toBeGreaterThan(0.5);
  expect(high.y + high.h).toBeLessThan(low.y);
  expect(low.y + low.h).toBeLessThan(1);
  expect(low).toMatchObject({ x: high.x, w: high.w, h: high.h });
});
test("the cover prompt states the shape of the canvas", () => {
  const bible = bibleSchema.parse({
    styleSheet: {
      artStyle: "Ink",
      mood: "Warm",
      palette: ["gold"],
      hexPalette: ["#ffffff"],
      world: "Shop",
      renderingNotes: "Flat",
    },
    characters: [
      { slug: "pip", name: "Pip", role: "protagonist", description: "A fox" },
    ],
    coverSpec: { title: "Pip", subtitle: "", imageryPrompt: "A fox" },
  });
  expect(coverPrompt(bible, "landscape")).toContain("wide landscape");
  expect(coverPrompt(bible, "portrait")).toContain("(3:4)");
});
test("landscape books print on A4 without stretching the art", async () => {
  const art = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const draw = spyOn(PDFPage.prototype, "drawImage");
  for (const [aspectRatio, ratio] of [
    ["landscape", 4 / 3],
    ["square", 1],
    ["portrait", 3 / 4],
  ] as const)
    for (const bleed of [0, 9]) {
      draw.mockClear();
      const pdf = await PDFDocument.load(
        await renderBookPdf({
          title: "A4",
          aspectRatio,
          bleed,
          pages: [{ art }],
        }),
      );
      const [sheet] = pdf.getPages();
      const [, box] = draw.mock.calls[0] ?? [];
      if (!sheet || !box) throw Error("Missing page");
      const { x = 0, y = 0, width = 0, height = 0 } = box;
      expect(width / height).toBeCloseTo(ratio);
      // The art covers the whole sheet, including the bleed.
      expect(x).toBeLessThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(0);
      expect(x + width).toBeGreaterThanOrEqual(sheet.getWidth() - 0.01);
      expect(y + height).toBeGreaterThanOrEqual(sheet.getHeight() - 0.01);
      if (aspectRatio === "landscape")
        expect(sheet.getTrimBox()).toMatchObject({
          width: 841.89,
          height: 595.28,
        });
    }
  draw.mockRestore();
});
test("every caption an author can save fits every panel", async () => {
  const art = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const texts = [
    "W".repeat(180),
    `R${"o".repeat(90)}ar!`,
    "Boom!\n".repeat(30),
    "W\n".repeat(90),
    "WWWWWWWWWWWWWW ".repeat(12),
  ];
  for (const aspectRatio of ["landscape", "square", "portrait"] as const)
    await renderBookPdf({
      title: "Fit",
      aspectRatio,
      pages: texts.flatMap((text) =>
        layouts.map((layout, i) => ({
          art,
          page: {
            pageNumber: i + 1,
            layout,
            vignettes: Array.from({ length: counts[layout] }, () => ({
              ...panel,
              bubbleText: text.slice(0, 180),
              bubblePosition: "center" as const,
            })),
          },
        })),
      ),
    });
}, 30_000);
test("kept wording must fit the pages and composition", () => {
  const book = {
    keepNarration: true,
    userPrompt: "a".repeat(1440),
    targetPageCount: 2,
  };
  expect(manuscriptTooLong(book)).toBe(false);
  expect(
    manuscriptTooLong({ ...book, userPrompt: `${book.userPrompt}b` }),
  ).toBe(true);
  expect(
    manuscriptTooLong({ ...book, userPrompt: `a${" \n".repeat(2000)}b` }),
  ).toBe(false);
  expect(manuscriptTooLong({ ...book, composition: "full-page" })).toBe(true);
  expect(
    manuscriptTooLong({
      ...book,
      composition: "full-page",
      keepNarration: false,
    }),
  ).toBe(false);
});
test("author notes keep page numbers and are absent when nothing was supplied", () => {
  const blank = { caption: " ", scene: "" };
  expect(authorNotes({})).toBe("");
  expect(authorNotes({ title: " ", pages: [blank] })).toBe("");
  const notes = authorNotes({
    title: "Pip",
    pages: [blank, { caption: "Boo!", scene: "" }],
  });
  expect(notes).toContain('"title":"Pip"');
  expect(notes).toContain('[{"page":2,"openingCaption":"Boo!"}]');
});
test("book translation validates language codes, structure, silent panels and caption lengths", () => {
  expect(isBookLanguage("en")).toBe(true);
  expect(isBookLanguage("ca")).toBe(true);
  expect(isBookLanguage("jp")).toBe(false);
  expect(Object.keys(bookLanguages)).toEqual([
    "en",
    "es",
    "fr",
    "de",
    "it",
    "pt",
    "ca",
  ]);
  expect(sameLanguage("es-ES", "es")).toBe(true);
  expect(sameLanguage("es", "en")).toBe(false);
  const split = pageSchema.parse({
    pageNumber: 1,
    layout: "split-horizontal",
    vignettes: [panel, { ...panel, vignetteId: "1b", bubbleText: "" }],
  });
  const source = {
    sourceLanguage: "es",
    targetLanguage: "en" as const,
    ageGroup: 4,
    title: "Roque y la llave",
    subtitle: "",
    narration: "Roque abrió el cofre.",
    characters: bible.characters,
    pages: [split],
  };
  const prompt = translationPrompt(source);
  expect(prompt).toContain("English");
  expect(prompt).toContain("at most 180 characters");
  expect(prompt).toContain("Roque y la llave");
  const good = {
    title: "  Roque and the Key  ",
    subtitle: "",
    narration: "Roque opened the chest.",
    pages: [
      {
        pageNumber: 1,
        captions: [
          { vignetteId: "1a", bubbleText: "Here I am! And you?" },
          { vignetteId: "1b", bubbleText: "" },
        ],
      },
    ],
  };
  expect(checkTranslation(source, good)).toEqual({
    value: {
      title: "Roque and the Key",
      subtitle: "",
      narration: "Roque opened the chest.",
      pages: good.pages,
    },
  });
  // Reject invented subtitles, overlong captions, filled silent panels, and empty spoken panels.
  expect(
    "issues" in checkTranslation(source, { ...good, subtitle: "Extra" }),
  ).toBe(true);
  expect(
    "issues" in
      checkTranslation(source, {
        ...good,
        pages: [
          {
            pageNumber: 1,
            captions: [
              { vignetteId: "1a", bubbleText: "A".repeat(181) },
              { vignetteId: "1b", bubbleText: "" },
            ],
          },
        ],
      }),
  ).toBe(true);
  expect(
    "issues" in
      checkTranslation(source, {
        ...good,
        pages: [
          {
            pageNumber: 1,
            captions: [
              { vignetteId: "1a", bubbleText: "Hi!" },
              { vignetteId: "1b", bubbleText: "Invented" },
            ],
          },
        ],
      }),
  ).toBe(true);
  expect(
    "issues" in
      checkTranslation(source, {
        ...good,
        pages: [
          {
            pageNumber: 1,
            captions: [
              { vignetteId: "1a", bubbleText: "" },
              { vignetteId: "1b", bubbleText: "" },
            ],
          },
        ],
      }),
  ).toBe(true);
});
