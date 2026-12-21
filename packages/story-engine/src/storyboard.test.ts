import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { authorNotes, type Bible, briefSchema, type Page } from "./index";

const generateText = mock();
const sdk = { ...(await import("ai")) };
mock.module("ai", () => ({ ...sdk, generateText }));
const { design, narrate, storyboard } = await import("./ai");
beforeEach(() => {
  generateText.mockReset();
});
afterAll(() => {
  mock.module("ai", () => sdk);
});

const bible: Bible = {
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
};
const page: Page = {
  pageNumber: 1,
  layout: "single",
  vignettes: [
    {
      vignetteId: "1a",
      speaker: null,
      bubbleText: "Hello",
      narrationGoal: "Begin",
      imageryPrompt: "A fox waves",
      charactersPresent: ["pip"],
      bubblePosition: null,
    },
  ],
};

test("a second board that misses the layout style is still accepted and edited", async () => {
  const brief = briefSchema.parse({
    userPrompt: "A fox waves",
    keepNarration: false,
    ageGroup: 4,
    language: "en",
    targetPageCount: 1,
    aspectRatio: "square",
    artStylePreset: "Ink",
    composition: "comic",
  });
  const usage = { inputTokens: 1, outputTokens: 1 };
  const [first] = page.vignettes;
  if (!first) throw Error("Missing test panel");
  const edited = { ...page, vignettes: [{ ...first, bubbleText: "Hi there" }] };
  generateText
    .mockResolvedValueOnce({ output: { pages: [page] }, usage })
    .mockResolvedValueOnce({ output: { pages: [page] }, usage })
    .mockResolvedValueOnce({ output: { edits: [edited] }, usage });
  const { value, usage: total } = await storyboard(brief, "A fox waves", bible);
  expect(value).toEqual([edited]);
  expect(total.inputTokens).toBe(3);
  expect(generateText.mock.calls[1]?.[0].prompt).toContain("strict majority");
});
test("the writer, editor and designer all receive the author's title and page notes", async () => {
  const brief = briefSchema.parse({
    userPrompt: "A fox waves",
    keepNarration: false,
    ageGroup: 4,
    language: "en",
    targetPageCount: 1,
    aspectRatio: "square",
    artStylePreset: "Ink",
  });
  const usage = { inputTokens: 1, outputTokens: 1 };
  const notes = authorNotes({
    title: "The Blue Lantern",
    pages: [{ caption: "Psst!", scene: "A lantern in the rain" }],
  });
  generateText
    .mockResolvedValueOnce({
      output: {
        prose: "Pip waves.",
        essentialEvents: [],
        payoff: "Pip waves",
        moralRequested: false,
        closingRequested: false,
      },
      usage,
    })
    .mockResolvedValueOnce({
      output: {
        pages: [],
        closingPage: "Pip waves.",
        moral: null,
        endMark: null,
      },
      usage,
    })
    .mockResolvedValueOnce({ output: { edits: [] }, usage })
    .mockResolvedValueOnce({
      output: {
        ...bible,
        characters: bible.characters.map((c) => ({
          ...c,
          anatomy: "Two eyes",
        })),
      },
      usage,
    });
  const { value } = await narrate(brief, undefined, notes);
  await design(brief, value, notes);
  expect(generateText).toHaveBeenCalledTimes(4);
  for (const [{ prompt }] of generateText.mock.calls)
    expect(prompt).toContain(notes);
});
