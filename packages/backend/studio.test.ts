/// <reference types="vite/client" />

import limiter from "@convex-dev/rate-limiter/test";
import workflow from "@convex-dev/workflow/test";
import { estimate, models } from "@embota/story-engine";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./convex/_generated/api";
import schema from "./convex/schema";
import { prefix, validateKey } from "./convex/storage";

const modules = import.meta.glob("./convex/**/*.ts");
const brief = {
  ageGroup: 3,
  artStylePreset: "Gouache",
  userPrompt: "¡Hola!",
  language: "es",
  aspectRatio: "square",
  keepNarration: true,
  targetPageCount: 2,
  reviewStoryboard: true,
} as const;
const images = new Map<string, Uint8Array>();
const cast = [
  {
    slug: "roque",
    description: "blond toddler",
    name: "Roque",
    role: "protagonist",
  },
];
const panel = {
  vignetteId: "1a",
  speaker: "roque",
  bubbleText: "¡Hola!",
  charactersPresent: ["roque"],
  narrationGoal: "Open the chest",
  imageryPrompt: "A boy holds a key",
  bubblePosition: "center",
};
const pages = [1, 2].map((pageNumber) => ({
  pageNumber,
  layout: "single",
  vignettes: [panel],
}));
const calls = vi.hoisted(() => ({ illustrate: vi.fn(), design: vi.fn() }));
vi.mock("@embota/story-engine/ai", async (original) => ({
  ...(await original<typeof import("@embota/story-engine/ai")>()),
  ...calls,
  storyboard: async () => ({
    value: pages,
    usage: estimate(models.text, 10, 20),
  }),
  inspect: async () => ({ value: [], usage: estimate(models.text, 20, 20) }),
}));
vi.mock("./convex/storage", async (original) => ({
  ...(await original<typeof import("./convex/storage")>()),
  storage: () => ({
    put: async (k: string, bytes: Uint8Array) => images.set(k, bytes),
    read: async (k: string) => images.get(k),
    clear: async () => images.clear(),
    sign: async (k: string) => "signed/" + k,
  }),
}));
function setup() {
  const t = convexTest(schema, modules);
  workflow.register(t);
  limiter.register(t);
  return {
    t,
    user: t.withIdentity({ subject: "user_1" }),
    other: t.withIdentity({ subject: "user_2" }),
    flush: () => t.finishAllScheduledFunctions(vi.runAllTimers, 500),
  };
}
describe("Book studio", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    images.clear();
    calls.design.mockResolvedValue({
      value: {
        styleSheet: {
          artStyle: "ink",
          mood: "warm",
          palette: ["gold"],
          hexPalette: ["#ffffff"],
          world: "shop",
          renderingNotes: "flat",
        },
        coverSpec: { title: "Roque", subtitle: "", imageryPrompt: "open" },
        characters: cast,
      },
      usage: estimate(models.text, 20, 40),
    });
    calls.illustrate.mockResolvedValue({
      value: Uint8Array.from(
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        ),
      ),
      type: "png",
      width: 1,
      height: 1,
      usage: estimate(models.final, 0, 0, 1),
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  test("isolation, review gates, versioning, free dialogue edits, exports and removal", async () => {
    const { t, user, other, flush } = setup();
    await expect(t.mutation(api.books.create, brief)).rejects.toThrow();
    const bookId = await user.mutation(api.books.create, {
      ...brief,
      composition: "mixed",
    });
    const get = async () => {
      await flush();
      const state = await user.query(api.books.get, { bookId });
      if (!state) throw Error("Missing story");
      return state;
    };
    const scope = { userId: "user_1", bookId };
    expect(validateKey(scope, prefix(scope) + "cover/v1.jpg")).toBeTruthy();
    expect(() => validateKey(scope, prefix(scope) + "../other")).toThrow();
    expect(await other.query(api.books.get, { bookId })).toBeNull();
    await expect(
      other.action(api.assets.sign, { bookId, keys: [] }),
    ).rejects.toThrow();
    await expect(
      other.mutation(api.assets.remove, { bookId }),
    ).rejects.toThrow();
    expect((await get()).book.status).toBe("awaiting_character_approval");
    const descriptions = cast.map(({ description, slug }) => ({
      description,
      slug,
    }));
    await user.mutation(api.books.characters, {
      bookId,
      approve: false,
      descriptions,
    });
    expect((await get()).book.sheetVersion).toBe(2);
    await user.mutation(api.books.characters, {
      bookId,
      approve: true,
      descriptions,
    });
    const board = await get();
    expect(board.book.status).toBe("awaiting_storyboard_approval");
    expect(board.book.composition).toBe("mixed");
    await user.mutation(api.books.savePages, {
      bookId,
      revision: board.book.revision,
      pages: board.pages.map((p, i) => ({
        id: p._id,
        pageNumber: i + 1,
        layout: i === 0 ? "wide-top" : "wide-bottom",
        vignettes: [
          panel,
          { ...panel, vignetteId: "1b" },
          { ...panel, vignetteId: "1c" },
        ],
      })),
    });
    await user.mutation(api.books.approve, {
      bookId,
      stage: "storyboard",
      drafts: true,
    });
    const drafts = await get();
    expect(drafts.pages.map((p) => p.layout)).toEqual([
      "wide-top",
      "wide-bottom",
    ]);
    expect(drafts.book.status).toBe("reviewing_drafts");
    await user.mutation(api.books.approve, {
      bookId,
      stage: "finals",
      drafts: false,
    });
    const ready = await get();
    expect(ready.book.status).toBe("ready");
    expect(ready.latest?.pageCount).toBe(3);
    expect(
      ready.latest?.pdfKey && images.get(ready.latest.pdfKey)?.length,
    ).toBeGreaterThan(100);
    const [first, second] = ready.pages;
    expect(first.version?.versionNumber).toBe(2);
    for (const [i, page] of ready.pages.entries())
      expect(page.version?.referenceKeys).toEqual([
        ready.characters[0].sheetImageKey,
        drafts.pages[i].version?.imageKey,
      ]);
    expect(
      await user.mutation(api.books.savePages, {
        bookId,
        revision: ready.book.revision,
        pages: ready.pages.map(({ _id, pageNumber, layout, vignettes }) => ({
          id: _id,
          pageNumber,
          layout,
          vignettes,
        })),
      }),
    ).toBe(ready.book.revision);
    await user.mutation(api.books.run, {
      bookId,
      action: { kind: "edit", instruction: "More blue", pageId: first._id },
    });
    const changed = await get();
    expect(changed.pages[1].activeVersionId).toBe(second.activeVersionId);
    expect(changed.pages[0].version?.referenceKeys).toEqual([
      first.version?.imageKey,
      ready.characters[0].sheetImageKey,
    ]);
    if (!first.activeVersionId) throw Error("No version");
    await user.mutation(api.books.selectVersion, {
      bookId,
      versionId: first.activeVersionId,
    });
    const reverted = await get();
    await user.mutation(api.books.savePages, {
      bookId,
      revision: reverted.book.revision,
      pages: [second, first].map((p, i) => ({
        id: p._id,
        pageNumber: i + 1,
        layout: p.layout,
        vignettes: p.vignettes.map((v) => ({ ...v, bubbleText: "¡Sí!" })),
      })),
    });
    await user.mutation(api.books.run, {
      bookId,
      action: { kind: "export", format: "print" },
    });
    const printed = await get();
    expect(printed.pages[0]._id).toBe(second._id);
    expect(printed.latest?.versionNumber).toBe(2);
    expect(printed.book.totalCostMicros).toBe(changed.book.totalCostMicros);
    await user.mutation(api.books.run, { bookId, action: { kind: "cover" } });
    const newCover = await get();
    expect(newCover.book.coverKey).not.toEqual(printed.book.coverKey);
    expect(newCover.pages[0].activeVersionId).toBe(
      printed.pages[0].activeVersionId,
    );
    await user.mutation(api.assets.remove, { bookId });
    await flush();
    expect(await user.query(api.books.get, { bookId })).toBeNull();
    expect(images.size).toBe(0);
  });
  test("retry resumes after the saved character bible", async () => {
    const { user, flush } = setup();
    for (let i = 0; i < 3; i++)
      calls.illustrate.mockRejectedValueOnce(Error("429"));
    const bookId = await user.mutation(api.books.create, brief);
    expect(
      (await user.query(api.books.get, { bookId }))?.book.composition,
    ).toBe("auto");
    await flush();
    expect((await user.query(api.books.get, { bookId }))?.book.status).toBe(
      "failed",
    );
    await user.mutation(api.books.run, { bookId, action: { kind: "retry" } });
    await flush();
    expect((await user.query(api.books.get, { bookId }))?.book.status).toBe(
      "awaiting_character_approval",
    );
    expect(calls.design).toHaveBeenCalledTimes(1);
  });
});
