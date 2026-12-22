import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import {
  authorNotes,
  type Bible,
  briefSchema,
  type Page,
  wordingChanges,
} from "./index";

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
describe("kept wording", () => {
  const manuscript =
    "Pip waves.\n«Hello, Moon!» says Pip.\nThe moon waves back.";
  const kept = briefSchema.parse({
    userPrompt: manuscript,
    keepNarration: true,
    ageGroup: 4,
    language: "en",
    targetPageCount: 2,
    aspectRatio: "square",
    artStylePreset: "Ink",
  });
  const usage = { inputTokens: 1, outputTokens: 1 };
  function board(...captions: string[]): Page[] {
    const [first] = page.vignettes;
    if (!first) throw Error("Missing test panel");
    return captions.map((bubbleText, i) => ({
      ...page,
      pageNumber: i + 1,
      vignettes: [{ ...first, vignetteId: `${i + 1}a`, bubbleText }],
    }));
  }
  const exact = board(
    "Pip waves. “Hello, Moon!”",
    "says Pip. The moon waves back.",
  );

  test("a different split, case or punctuation is not a change", () => {
    expect(wordingChanges(manuscript, exact)).toEqual({
      count: 0,
      missing: [],
      added: [],
    });
  });
  test("missing and added words are quoted as written", () => {
    expect(
      wordingChanges(
        manuscript,
        board("Pip happily waves.", "The moon waves back."),
      ),
    ).toEqual({
      count: 5,
      missing: ["«Hello, Moon!» says Pip."],
      added: ["happily"],
    });
    expect(
      wordingChanges(
        manuscript,
        board(
          "Pip waves. Hello, Moon! says Pip.",
          "Pip waves. The moon waves back.",
        ),
      ),
    ).toMatchObject({ count: 2, missing: [] });
  });
  test("an author's own opening caption is not a change, but text it replaces is missing", () => {
    const plan = [
      { caption: "", scene: "" },
      { caption: "That night…", scene: "" },
    ];
    const [first, second] = exact;
    if (!first || !second?.vignettes[0]) throw Error("Missing test page");
    const extra = {
      ...second,
      layout: "split-horizontal" as const,
      vignettes: [
        { ...second.vignettes[0], vignetteId: "2o", bubbleText: "That night…" },
        ...second.vignettes,
      ],
    };
    expect(wordingChanges(manuscript, [first, extra], plan).count).toBe(0);
    expect(wordingChanges(manuscript, exact, plan)).toMatchObject({
      missing: ["says Pip.\nThe moon waves back."],
      added: [],
    });
  });
  test("a board that changes the words is corrected once", async () => {
    generateText
      .mockResolvedValueOnce({
        output: { pages: board("Pip waves.", "The moon waves back.") },
        usage,
      })
      .mockResolvedValueOnce({ output: { pages: exact }, usage });
    const { value, usage: total } = await storyboard(kept, manuscript, bible);
    expect(value).toEqual(exact);
    expect(total.inputTokens).toBe(2);
    expect(generateText).toHaveBeenCalledTimes(2);
    expect(generateText.mock.calls[1]?.[0].prompt).toContain(
      '"missingFromCaptions":["«Hello, Moon!» says Pip."]',
    );
  });
  test("an exact board needs no second request", async () => {
    generateText.mockResolvedValueOnce({ output: { pages: exact }, usage });
    await storyboard(kept, manuscript, bible);
    expect(generateText).toHaveBeenCalledTimes(1);
  });
  test("a failed correction keeps the usable board", async () => {
    const first = board("Pip waves.", "The moon waves back.");
    generateText
      .mockResolvedValueOnce({ output: { pages: first }, usage })
      .mockRejectedValueOnce(Error("Caption too long"));
    expect((await storyboard(kept, manuscript, bible)).value).toEqual(first);
    generateText.mockRejectedValueOnce(Error("503"));
    await expect(storyboard(kept, manuscript, bible)).rejects.toThrow("503");
  });
  test("a worse correction does not replace the closer board", async () => {
    const close = board("Pip waves. Hello, Moon! says", "The moon waves back.");
    generateText
      .mockResolvedValueOnce({ output: { pages: close }, usage })
      .mockResolvedValueOnce({
        output: { pages: board("Pip", "The moon") },
        usage,
      });
    expect((await storyboard(kept, manuscript, bible)).value).toEqual(close);
  });
});
