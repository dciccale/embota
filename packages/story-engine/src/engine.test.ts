import { expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import {
  bibleSchema,
  briefSchema,
  counts,
  estimate,
  layouts,
  models,
  pagePrompt,
  pageSchema,
  storyboardSchema,
} from "./index";
import { renderBookPdf } from "./pdf";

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
test("age limits and model estimates", () => {
  expect(briefSchema.shape.ageGroup.safeParse(9).success).toBe(false);
  expect(estimate(models.text, 100, 100).costMicros).toBe(60);
  expect(estimate(models.final, 0, 0, 1).costMicros).toBe(70000);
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
