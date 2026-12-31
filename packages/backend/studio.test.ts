/// <reference types="vite/client" />

import credits from "@clipin/convex-credits/test";
import { TeamsClient } from "@clipin/convex-teams";
import teams from "@clipin/convex-teams/test";
import limiter from "@convex-dev/rate-limiter/test";
import stripeTest from "@convex-dev/stripe/test";
import workflow from "@convex-dev/workflow/test";
import { estimate, models } from "@embota/press";
import type { FunctionArgs } from "convex/server";
import { convexTest } from "convex-test";
import sharp from "sharp";
import Stripe from "stripe";
import { Webhook } from "svix";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { copyKey, coveredFace, sideBands, sizes } from "./artwork";
import { hasSideBands } from "./borders";
import { offers } from "./catalog";
import { api, components, internal } from "./convex/_generated/api";
import type { Id } from "./convex/_generated/dataModel";
import { workflow as bookWorkflow } from "./convex/jobs";
import schema from "./convex/schema";
import { prefix, validateKey } from "./convex/storage";
import { productionSite, stripeConfig } from "./stripe";

const modules = import.meta.glob("./convex/**/*.ts");
const client = new TeamsClient(components.teams);
const paginationOpts = { numItems: 10, cursor: null };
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
// The tests replace the clock later.
const realImmediate = setImmediate;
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
  bubblePosition: "center" as const,
};
const pages = [1, 2].map((pageNumber) => ({
  pageNumber,
  layout: "single",
  vignettes: [{ ...panel, vignetteId: pageNumber + "a" }],
}));
const calls = vi.hoisted(() => ({
  narrate: vi.fn(),
  storyboard: vi.fn(),
  translateBook: vi.fn(),
  illustrate: vi.fn(),
  design: vi.fn(),
  inspect: vi.fn(),
  findFaces: vi.fn(),
  clear: vi.fn(),
  copy: vi.fn(),
}));
vi.mock("@embota/world-stories/ai", async (original) => ({
  ...(await original<typeof import("@embota/world-stories/ai")>()),
  ...calls,
}));
vi.mock("@embota/press/ai", async (original) => ({
  ...(await original<typeof import("@embota/press/ai")>()),
  illustrate: calls.illustrate,
  isBusy: (error: unknown) => String(error) === "Error: busy",
}));
const stripeApi = vi.hoisted(() => ({
  create: vi.fn(),
  retrieve: vi.fn(),
  expire: vi.fn(),
}));
vi.mock("./stripe", async (original) => ({
  ...(await original<typeof import("./stripe")>()),
  connect: async () => ({ checkout: { sessions: stripeApi } }),
  findPrice: async () => "price_test",
}));
// Most fixtures are shorter than a real book to keep the tests small.
const floor = vi.hoisted(() => ({ enforced: false }));
vi.mock("./catalog", async (original) => {
  const catalog = await original<typeof import("./catalog")>();
  return {
    ...catalog,
    get minPages() {
      return floor.enforced ? catalog.minPages : 1;
    },
  };
});
vi.mock("./convex/storage", async (original) => ({
  ...(await original<typeof import("./convex/storage")>()),
  storage: (scope: Parameters<typeof prefix>[0]) => ({
    put: async (k: string, bytes: Uint8Array) => images.set(k, bytes),
    read: async (k: string) => images.get(k),
    clear: async () => {
      await calls.clear();
      for (const key of images.keys())
        if (key.startsWith(prefix(scope))) images.delete(key);
    },
    copy: async (
      target: Parameters<typeof prefix>[0],
      only?: ReadonlySet<string>,
    ) => {
      await calls.copy();
      const keys = [...images.keys()].filter(
        (k) => k.startsWith(prefix(scope)) && (!only || only.has(k)),
      );
      for (const key of keys) {
        const bytes = images.get(key);
        if (bytes)
          images.set(prefix(target) + key.slice(prefix(scope).length), bytes);
      }
      return keys;
    },
    sign: async (k: string) => "signed/" + k,
  }),
}));
// The studio never receives these fields, so read them from the database.
async function savedVersions(
  t: Pick<ReturnType<typeof convexTest<typeof schema.tables>>, "run">,
  pages: { activeVersionId?: Id<"pageVersions"> }[],
) {
  return t.run((ctx) =>
    Promise.all(
      pages.map((p) =>
        p.activeVersionId
          ? ctx.db.get("pageVersions", p.activeVersionId)
          : null,
      ),
    ),
  );
}
type User = ReturnType<
  ReturnType<typeof convexTest<typeof schema.tables>>["withIdentity"]
>;
// The books in this person's own library.
async function shelf(who: Pick<User, "query" | "mutation">) {
  const workspaceId = await who.mutation(api.workspaces.ensure, {});
  return who.query(api.books.list, { workspaceId, paginationOpts });
}
function setup() {
  const t = convexTest(schema, modules);
  teams.register(t);
  credits.register(t);
  workflow.register(t);
  stripeTest.register(t);
  limiter.register(t);
  return {
    t,
    user: t.withIdentity({ subject: "user_1" }),
    other: t.withIdentity({ subject: "user_2" }),
    // Skip to the next job only when no job runs. Meanwhile the clock crawls.
    // Otherwise the time limit of a picture passes before the picture is finished.
    flush: async () => {
      for (;;) {
        let running = true;
        let waited = false;
        const jobs = t.finishInProgressScheduledFunctions().finally(() => {
          running = false;
        });
        await new Promise((resolve) => realImmediate(resolve));
        while (running) {
          waited = true;
          await vi.advanceTimersByTimeAsync(1);
        }
        await jobs;
        // The last tick can start another job.
        if (waited) continue;
        if (!vi.getTimerCount()) return;
        vi.advanceTimersToNextTimer();
      }
    },
  };
}
describe("Book studio", () => {
  // The workflow and PDF modules share a scheduler across these test cases.
  beforeAll(() => {
    vi.useFakeTimers();
  });
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv(
      "CONVEX_SITE_URL",
      "https://acrobatic-possum-399.eu-west-1.convex.site",
    );
    vi.stubEnv("STRIPE_SECRET_KEY", undefined);
    vi.clearAllMocks();
    images.clear();
    calls.storyboard.mockImplementation(async () => ({
      value: structuredClone(pages),
      usage: estimate(models.text, 10, 20),
    }));
    calls.translateBook.mockImplementation(async (book) => ({
      value: {
        title: `${book.title} (${book.targetLanguage})`,
        subtitle: book.subtitle
          ? `${book.subtitle} (${book.targetLanguage})`
          : "",
        narration: book.narration
          ? `${book.narration} (${book.targetLanguage})`
          : undefined,
        pages: book.pages.map(
          (p: {
            pageNumber: number;
            vignettes: { vignetteId: string; bubbleText: string }[];
          }) => ({
            pageNumber: p.pageNumber,
            captions: p.vignettes.map((v) => ({
              vignetteId: v.vignetteId,
              bubbleText: v.bubbleText
                ? `${v.bubbleText} (${book.targetLanguage})`
                : "",
            })),
          }),
        ),
      },
      usage: estimate(models.text, 15, 25),
    }));
    calls.inspect.mockResolvedValue({
      value: [],
      usage: estimate(models.text, 20, 20),
    });
    calls.findFaces.mockImplementation(async (pieces: Uint8Array[]) => ({
      value: pieces.map(() => "none"),
      usage: estimate(models.text, 10, 10),
    }));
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
  // Every test uses the same IDs. Drop the jobs that a failed test left behind.
  afterEach(() => {
    vi.clearAllTimers();
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });
  function group() {
    const { t, flush } = setup();
    function person(id: string, verified = true) {
      return t.withIdentity({
        subject: "user_" + id,
        name: id,
        email: id + "@example.com",
        emailVerified: verified,
      });
    }
    const owner = person("ana"),
      admin = person("leo"),
      member = person("sam");
    return { t, owner, admin, member, person, flush };
  }
  test("the book reports creative handoffs without changing the saved draft revision", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { owner, flush } = group();
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      keepNarration: false,
    });
    const get = () => owner.query(api.books.get, { bookId });
    const seen: string[] = [];
    async function record() {
      const story = await get();
      const library = await shelf(owner);
      expect(library.page[0]?.activity).toBe(story?.book.activity);
      expect(library.page[0]).not.toHaveProperty("narration");
      seen.push(story?.book.activity ?? "idle");
    }
    calls.narrate.mockImplementationOnce(async (_, report) => {
      await record();
      await report("edit");
      await record();
      await report("readThrough");
      await record();
      return { value: "¡Hola!", usage: estimate(models.text, 10, 20) };
    });
    const design = calls.design.getMockImplementation();
    calls.design.mockImplementationOnce(async (...args) => {
      await record();
      return design?.(...args);
    });
    calls.storyboard.mockImplementationOnce(async (_, __, ___, report) => {
      await record();
      await report("review");
      await record();
      return {
        value: structuredClone(pages),
        usage: estimate(models.text, 10, 20),
      };
    });
    await owner.mutation(api.billing.preview, { bookId });
    await flush();
    await record();
    expect(seen).toEqual([
      "narrate",
      "edit",
      "readThrough",
      "design",
      "storyboard",
      "review",
      "idle",
    ]);
    expect((await get())?.book).toMatchObject({
      status: "plan_ready",
      revision: 0,
    });
    expect(calls.illustrate).not.toHaveBeenCalled();
  });
  test("a book from before the worlds is listed as a story", async () => {
    const { owner, t } = group();
    const bookId = await owner.mutation(api.books.create, brief);
    const world = async () => (await shelf(owner)).page[0]?.world;
    expect(
      await t.run((ctx) => ctx.db.get("books", bookId)),
    ).not.toHaveProperty("world");
    expect(await world()).toBe("stories");
    await t.run((ctx) => ctx.db.patch("books", bookId, { world: "science" }));
    expect(await world()).toBe("science");
  });
  test("deletion is blocked for active jobs and is atomic once the plan is ready", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { owner, flush, t } = group();
    const bookId = await owner.mutation(api.books.create, brief);
    const remove = () => owner.mutation(api.assets.remove, { bookId });
    const card = async () => (await shelf(owner)).page[0];
    expect((await card())?.canDelete).toBe(true);
    for (const status of [
      "generating_bible",
      "generating_storyboard",
      "generating_drafts",
      "generating_finals",
      "exporting_pdf",
    ] as const) {
      await t.run((ctx) => ctx.db.patch("books", bookId, { status }));
      expect((await card())?.canDelete).toBe(false);
      await expect(remove()).rejects.toThrow("Wait for processing");
    }
    await t.run((ctx) => ctx.db.patch("books", bookId, { status: "draft" }));
    await owner.mutation(api.billing.preview, { bookId });
    await expect(remove()).rejects.toThrow("Wait for processing");
    await flush();
    expect(await card()).toMatchObject({
      status: "plan_ready",
      canDelete: true,
    });
    await remove();
    expect(await card()).toMatchObject({
      status: "deleting",
      canDelete: false,
    });
    await expect(remove()).rejects.toThrow("already being deleted");
    await expect(
      owner.mutation(internal.billing.reserve, { bookId, plan: "pro" }),
    ).rejects.toThrow();
    await flush();
    expect(await card()).toBeUndefined();
    expect((await owner.query(api.billing.options, {})).used).toBe(true);
  });
  test("free drafts keep the author's words through preview and lock during checkout", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { owner, member, flush, t } = group();
    const bookId = await owner.mutation(api.books.create, brief);
    const { reviewStoryboard: _, ...spec } = brief;
    const draft = {
      ...spec,
      bookId,
      revision: 0,
      title: "El faro",
      pagePlan: [
        { caption: "Se encendió la luz.", scene: "El faro en la noche" },
        { caption: "", scene: "" },
      ],
    };
    await expect(member.mutation(api.books.saveDraft, draft)).rejects.toThrow();
    expect(await owner.mutation(api.books.saveDraft, draft)).toBe(1);
    await expect(owner.mutation(api.books.saveDraft, draft)).rejects.toThrow();
    expect(calls.design).not.toHaveBeenCalled();
    expect(calls.illustrate).not.toHaveBeenCalled();
    await owner.mutation(api.billing.preview, { bookId });
    await flush();
    const story = await owner.query(api.books.get, { bookId });
    if (!story) throw Error("Missing book");
    expect(story.book.status).toBe("plan_ready");
    expect(calls.illustrate).not.toHaveBeenCalled();
    expect(story.book.title).toBe(draft.title);
    expect(story.pages[0]?.vignettes[0]?.bubbleText).toBe(
      "Se encendió la luz.",
    );
    const pages = story.pages.map(({ _id, pageNumber, layout, vignettes }) => ({
      id: _id,
      pageNumber,
      layout,
      vignettes: vignettes.map((v) =>
        pageNumber === 1 ? { ...v, bubbleText: "¡Luz!" } : v,
      ),
    }));
    const revision = await owner.mutation(api.books.savePages, {
      bookId,
      revision: story.book.revision,
      pages,
    });
    expect(
      (await owner.query(api.books.get, { bookId }))?.pages[0]?.vignettes[0]
        ?.bubbleText,
    ).toBe("¡Luz!");
    const order = await owner.mutation(internal.billing.reserve, {
      bookId,
      plan: "pro",
    });
    expect((await shelf(owner)).page[0]?.canDelete).toBe(false);
    await expect(owner.mutation(api.assets.remove, { bookId })).rejects.toThrow(
      "Cancel checkout",
    );
    await expect(
      owner.mutation(api.books.savePages, { bookId, revision, pages }),
    ).rejects.toThrow();
    await expect(
      owner.mutation(api.billing.illustrateSample, { bookId, revision }),
    ).rejects.toThrow();
    const ids = { orderId: order._id, sessionId: "cs_test_skip" };
    await t.mutation(internal.billing.bind, ids);
    await t.mutation(internal.billing.settle, {
      ...ids,
      bookId,
      paid: true,
      plan: "pro",
      currency: "eur",
      cents: 999,
      orgId: order.workspaceId,
    });
    await flush();
    const paid = await owner.query(api.books.get, { bookId });
    expect(paid?.book.status).toBe("awaiting_character_approval");
    expect(paid?.pages[0]?.vignettes[0]?.bubbleText).toBe("¡Luz!");
    expect(calls.illustrate).toHaveBeenCalledTimes(1);
  });
  test("a new design note after sampling updates the sheet once and keeps the edited panels", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    calls.narrate.mockResolvedValueOnce({
      firstDraft: "Era de noche.",
      value: "Aquella noche brillaba una estrella.",
      usage: estimate(models.text, 12, 24),
    });
    const { owner, t, flush } = group();
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      keepNarration: false,
    });
    const get = () => owner.query(api.books.get, { bookId });
    await owner.mutation(api.billing.preview, { bookId });
    await flush();
    const plan = await get();
    if (!plan) throw Error("Missing plan");
    expect(plan.book.firstDraft).toBe("Era de noche.");
    expect(plan.book.narration).toBe("Aquella noche brillaba una estrella.");
    const pages = plan.pages.map(({ _id, pageNumber, layout, vignettes }) => ({
      id: _id,
      pageNumber,
      layout,
      vignettes,
    }));
    const first = pages[0];
    if (!first) throw Error("Missing page");
    first.layout = "split-horizontal";
    first.vignettes.push({ ...panel, vignetteId: "1b", bubbleText: "¡Mira!" });
    const revision = await owner.mutation(api.books.savePages, {
      bookId,
      revision: plan.book.revision,
      pages,
    });
    await owner.mutation(api.billing.illustrateSample, { bookId, revision });
    await flush();
    const sample = await get();
    if (!sample) throw Error("Missing sample");
    await expect(
      owner.mutation(api.books.savePages, {
        bookId,
        revision: sample.book.revision,
        pages: pages.map((p) => ({
          ...p,
          layout: "single" as const,
          vignettes: [panel],
        })),
      }),
    ).rejects.toThrow("layouts");
    await owner.mutation(api.books.savePages, {
      bookId,
      revision: sample.book.revision,
      pages,
      artNotes: [{ slug: "roque", note: "Scarf color #276daa." }],
    });
    expect((await get())?.book.sheetNeedsUpdate).toBe(true);
    expect(calls.illustrate).toHaveBeenCalledTimes(3);
    const order = await owner.mutation(internal.billing.reserve, {
      bookId,
      plan: "pro",
    });
    const ids = { orderId: order._id, sessionId: "cs_test_update" };
    await t.mutation(internal.billing.bind, ids);
    await t.mutation(internal.billing.settle, {
      ...ids,
      bookId,
      paid: true,
      plan: "pro",
      currency: "eur",
      cents: 999,
      orgId: order.workspaceId,
    });
    await flush();
    const paid = await get();
    expect(paid?.book.sheetVersion).toBe(2);
    expect(paid?.book.sheetNeedsUpdate).toBeUndefined();
    expect(paid?.book.redraws).toBe(3);
    expect(paid?.pages[0]?.vignettes[1]?.bubbleText).toBe("¡Mira!");
    expect(calls.illustrate).toHaveBeenCalledTimes(4);
    expect(calls.illustrate.mock.calls[3]?.[0].prompt).toContain("#276daa");
    expect(calls.illustrate.mock.calls[3]?.[0].images).toHaveLength(1);
    await expect(
      owner.mutation(api.books.characters, {
        bookId,
        approve: true,
        descriptions: [
          { slug: "roque", description: "blond toddler", artNote: "pink" },
        ],
      }),
    ).rejects.toThrow("Regenerate");
  });
  test("a sample checks identities, redraws the same pages once after reordering and stays gated", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { t, owner, flush } = group();
    calls.storyboard.mockResolvedValueOnce({
      value: [...pages, { ...pages[0], pageNumber: 3 }],
      usage: estimate(models.text, 10, 20),
    });
    const issue = "identity: The vehicle became human. Keep the vehicle body.";
    calls.inspect.mockResolvedValueOnce({
      value: [issue],
      usage: estimate(models.text, 10, 20),
    });
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      targetPageCount: 3,
    });
    const get = () => owner.query(api.books.get, { bookId });
    await owner.mutation(api.billing.preview, { bookId });
    await flush();
    await owner.mutation(api.billing.illustrateSample, { bookId, revision: 0 });
    await flush();
    const first = await get();
    if (!first) throw Error("Missing sample");
    expect(calls.inspect).toHaveBeenCalledTimes(2);
    expect(first.pages.flatMap((p) => p.version?.qaIssues ?? [])).toEqual([
      issue,
    ]);
    const revision = await owner.mutation(api.books.savePages, {
      bookId,
      revision: first.book.revision,
      pages: first.pages
        .slice()
        .reverse()
        .map(({ _id, layout, vignettes }, i) => ({
          id: _id,
          layout,
          pageNumber: i + 1,
          vignettes: vignettes.map((v) => ({
            ...v,
            imageryPrompt: "Under a tree",
          })),
        })),
    });
    const redraw = () =>
      owner.mutation(api.billing.illustrateSample, {
        bookId,
        revision,
        redraw: true,
      });
    await expect(
      owner.mutation(api.billing.illustrateSample, {
        bookId,
        revision: first.book.revision,
        redraw: true,
      }),
    ).rejects.toThrow();
    await redraw();
    await expect(redraw()).rejects.toThrow();
    await flush();
    const updated = await get();
    if (!updated) throw Error("Missing new sample");
    expect(updated.book).toMatchObject({
      status: "preview_ready",
      edition: "preview",
      sheetVersion: 1,
      sampleRedrawn: true,
    });
    expect(updated.pages.map((p) => p.versionCount)).toEqual([0, 2, 2]);
    expect(calls.illustrate).toHaveBeenCalledTimes(5);
    expect(calls.inspect).toHaveBeenCalledTimes(4);
    const versions = await savedVersions(t, updated.pages);
    expect(versions.some((v) => v?.promptUsed.includes(issue))).toBe(true);
    expect(
      versions
        .slice(1)
        .every((v) => v?.qaPassed && v.promptUsed.includes("Under a tree")),
    ).toBe(true);
    await expect(
      owner.mutation(api.billing.illustrateSample, {
        bookId,
        revision: updated.book.revision,
        redraw: true,
      }),
    ).rejects.toThrow();
  });
  test("only development can extend a used sample by three redraws", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { owner, t, flush } = group();
    const bookId = await owner.mutation(api.books.create, brief);
    const get = async () => {
      const story = await owner.query(api.books.get, { bookId });
      if (!story) throw Error("Missing sample");
      return story;
    };
    const grant = () =>
      t.mutation(internal.billing.grantTestSampleRedraws, { bookId });
    const redraw = (revision: number) =>
      owner.mutation(api.billing.illustrateSample, {
        bookId,
        revision,
        redraw: true,
      });
    await owner.mutation(api.billing.preview, { bookId });
    await flush();
    await owner.mutation(api.billing.illustrateSample, { bookId, revision: 0 });
    await flush();
    await expect(grant()).rejects.toThrow("completed sample");
    await redraw((await get()).book.revision);
    await flush();
    vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
    await expect(grant()).rejects.toThrow("development only");
    vi.stubEnv(
      "CONVEX_SITE_URL",
      "https://acrobatic-possum-399.eu-west-1.convex.site",
    );
    await grant();
    for (const remaining of [3, 2, 1]) {
      const { book, pages, characters } = await get();
      expect(book.testSampleRedraws).toBe(remaining);
      const revision = await owner.mutation(api.books.savePages, {
        bookId,
        revision: book.revision,
        pages: pages.map(({ _id, layout, pageNumber, vignettes }) => ({
          id: _id,
          layout,
          pageNumber,
          vignettes,
        })),
        artNotes: [{ slug: "roque", note: `Draw ${remaining} stars` }],
      });
      await redraw(revision);
      await expect(redraw(revision)).rejects.toThrow();
      await flush();
      const updated = await get();
      expect(updated.book.status).toBe("preview_ready");
      expect(updated.characters[0]?.sheetImageKey).not.toBe(
        characters[0]?.sheetImageKey,
      );
      expect(updated.pages.map((p) => p.versionCount)).toEqual([
        6 - remaining,
        6 - remaining,
      ]);
      expect(updated.pages.every((p) => p.version?.qaPassed)).toBe(true);
    }
    const { book } = await get();
    expect(book.testSampleRedraws).toBe(0);
    expect(book.redraws).toBeUndefined();
    await expect(redraw(book.revision)).rejects.toThrow();
  });
  test("an existing unchecked sample can redraw its sheet and pages and still resume on purchase", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { owner, t, flush } = group();
    const bookId = await owner.mutation(api.books.create, brief);
    const get = () => owner.query(api.books.get, { bookId });
    // Start the workflow with the arguments used before sample checks existed.
    await t.run(async (ctx) => {
      const book = await ctx.db.get("books", bookId);
      if (!book) throw Error("No book");
      const context = {
        bookId,
        workspaceId: book.workspaceId,
        actorId: book.createdBy,
      };
      await ctx.db.insert("trials", { actorId: book.createdBy, bookId });
      const activeWorkflowId = await bookWorkflow.start(
        ctx,
        internal.jobs.createBookWorkflow,
        {
          ...context,
          keepNarration: true,
          reviewStoryboard: true,
          preview: true,
          planFirst: true,
          finishing: { autoRepair: true, skipDrafts: true },
        },
        { context, onComplete: internal.jobs.finish, startAsync: true },
      );
      await ctx.db.patch("books", bookId, {
        activeWorkflowId,
        edition: "preview",
        status: "generating_bible",
      });
    });
    await flush();
    await owner.mutation(api.billing.illustrateSample, { bookId, revision: 0 });
    await flush();
    const first = await get();
    if (!first) throw Error("Missing sample");
    expect(calls.inspect).not.toHaveBeenCalled();
    const note = "Keep the monster truck body in every panel.";
    const revision = await owner.mutation(api.books.savePages, {
      bookId,
      revision: first.book.revision,
      pages: first.pages.map(({ _id, layout, pageNumber, vignettes }) => ({
        id: _id,
        layout,
        pageNumber,
        vignettes,
      })),
      artNotes: [{ slug: "roque", note }],
    });
    await owner.mutation(api.billing.illustrateSample, {
      bookId,
      revision,
      redraw: true,
    });
    await flush();
    const updated = await get();
    if (!updated) throw Error("Missing new sample");
    const sheet = updated.characters[0]?.sheetImageKey;
    expect(sheet).not.toBe(first.characters[0]?.sheetImageKey);
    expect(updated.book).toMatchObject({
      status: "preview_ready",
      sheetVersion: 2,
      sampleRedrawn: true,
    });
    expect(updated.book.sheetNeedsUpdate).toBeUndefined();
    expect(calls.illustrate).toHaveBeenCalledTimes(6);
    expect(calls.inspect).toHaveBeenCalledTimes(2);
    expect(
      calls.illustrate.mock.calls
        .slice(3)
        .every(
          ([args]) =>
            args.tier === "draft" &&
            args.prompt.includes(note) &&
            args.images.length === 1,
        ),
    ).toBe(true);
    for (const version of await savedVersions(t, updated.pages))
      expect(version?.referenceKeys).toEqual([sheet]);
    const plan = "pro" as const;
    const order = await owner.mutation(internal.billing.reserve, {
      bookId,
      plan,
    });
    const ids = { orderId: order._id, sessionId: "cs_test_redrawn" };
    await t.mutation(internal.billing.bind, ids);
    await t.mutation(internal.billing.settle, {
      ...ids,
      bookId,
      plan,
      paid: true,
      currency: "eur",
      cents: 999,
      orgId: order.workspaceId,
    });
    await flush();
    expect((await get())?.book).toMatchObject({
      status: "awaiting_character_approval",
      edition: plan,
      redraws: 3,
      sheetVersion: 2,
    });
    expect(calls.illustrate).toHaveBeenCalledTimes(6);
  });
  test("a verified preview waits for a matching payment and grants redraws once", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { owner, person, t, flush } = group();
    const bookId = await owner.mutation(api.books.create, brief);
    const get = async () => await owner.query(api.books.get, { bookId });
    expect((await get())?.book.status).toBe("draft");
    expect(calls.illustrate).not.toHaveBeenCalled();
    const unverified = person("ana", false);
    await expect(
      unverified.mutation(api.billing.preview, { bookId }),
    ).rejects.toThrow("verified");
    await owner.mutation(api.billing.preview, { bookId });
    await flush();
    const planned = await get();
    if (!planned) throw Error("Missing plan");
    expect(planned.book.status).toBe("plan_ready");
    expect(calls.illustrate).not.toHaveBeenCalled();
    const plannedPages = planned.pages.map(
      ({ _id, pageNumber, layout, vignettes }) => ({
        id: _id,
        pageNumber,
        layout,
        vignettes,
      }),
    );
    const revision = await owner.mutation(api.books.savePages, {
      bookId,
      revision: planned.book.revision,
      pages: plannedPages,
      artNotes: [{ slug: "roque", note: "Blue scarf" }],
    });
    await expect(
      owner.mutation(api.billing.illustrateSample, {
        bookId,
        revision: planned.book.revision,
      }),
    ).rejects.toThrow();
    await owner.mutation(api.billing.illustrateSample, { bookId, revision });
    await expect(
      owner.mutation(api.billing.illustrateSample, { bookId, revision }),
    ).rejects.toThrow();
    await flush();
    expect(calls.illustrate.mock.calls[0]?.[0].prompt).toContain("Blue scarf");
    const sheet = (await get())?.characters[0]?.sheetImageKey;
    expect(sheet).toBeTruthy();
    expect((await get())?.book.status).toBe("preview_ready");
    expect(calls.illustrate).toHaveBeenCalledTimes(3);
    const another = await owner.mutation(api.books.create, brief);
    await expect(
      owner.mutation(api.billing.preview, { bookId: another }),
    ).rejects.toThrow("verified");
    await expect(
      owner.mutation(api.books.run, { bookId, action: { kind: "cover" } }),
    ).rejects.toThrow();
    const plan = "pro" as const;
    const order = await owner.mutation(internal.billing.reserve, {
      bookId,
      plan,
    });
    expect(
      (await owner.mutation(internal.billing.reserve, { bookId, plan }))._id,
    ).toBe(order._id);
    await expect(
      owner.mutation(internal.billing.reserve, { bookId, plan: "plus" }),
    ).rejects.toThrow();
    const ids = { orderId: order._id, sessionId: "cs_test_session" };
    await t.mutation(internal.billing.bind, ids);
    const payment = {
      ...ids,
      paid: true,
      bookId,
      plan,
      currency: "eur",
      cents: 999,
      orgId: order.workspaceId,
    };
    await expect(
      t.mutation(internal.billing.settle, { ...payment, cents: 100 }),
    ).rejects.toThrow();
    await expect(
      t.mutation(internal.billing.settle, { ...payment, sessionId: "wrong" }),
    ).rejects.toThrow();
    await t.mutation(internal.billing.settle, payment);
    await t.mutation(internal.billing.settle, payment);
    await flush();
    expect((await get())?.characters[0]?.sheetImageKey).toBe(sheet);
    expect(calls.illustrate).toHaveBeenCalledTimes(3);
    expect((await get())?.book).toMatchObject({
      status: "awaiting_character_approval",
      edition: "pro",
      redraws: 3,
    });
    await owner.mutation(api.books.characters, {
      bookId,
      approve: true,
      descriptions: cast.map(({ description, slug }) => ({
        description,
        slug,
      })),
    });
    await flush();
    expect((await get())?.pages).toHaveLength(2);
    await expect(
      owner.mutation(api.books.approve, {
        bookId,
        stage: "storyboard",
        drafts: true,
      }),
    ).rejects.toThrow("unavailable");
    await expect(
      owner.mutation(internal.billing.reserve, { bookId, plan: "upgrade" }),
    ).rejects.toThrow("not on sale");
  });
  const miniBrief = {
    ...brief,
    keepNarration: false,
    mini: true,
    targetPageCount: offers.mini.pages,
  };
  test("Mini requires its own fixed-length draft and skips the free sample", async () => {
    const { owner } = checkout();
    await expect(
      owner.mutation(api.books.create, { ...miniBrief, targetPageCount: 7 }),
    ).rejects.toThrow("Invalid Mini");
    const bookId = await owner.mutation(api.books.create, miniBrief);
    await expect(
      owner.mutation(api.billing.preview, { bookId }),
    ).rejects.toThrow("Preview unavailable");
    await expect(
      owner.mutation(internal.billing.reserve, { bookId, plan: "plus" }),
    ).rejects.toThrow("unavailable");
    const other = await owner.mutation(api.books.create, brief);
    await expect(
      owner.mutation(internal.billing.reserve, { bookId: other, plan: "mini" }),
    ).rejects.toThrow("unavailable");
    expect(calls.illustrate).not.toHaveBeenCalled();
  });
  test.each(["plus", "pro"] as const)(
    "%s starts at 8 pages, before a preview or a purchase",
    async (plan) => {
      floor.enforced = true;
      try {
        const { owner, t } = checkout();
        const { reviewStoryboard: _review, ...draft } = brief;
        const bookId = await owner.mutation(api.books.create, brief);
        const reserve = () =>
          owner.mutation(internal.billing.reserve, { bookId, plan });
        const resize = (count: number, revision: number) =>
          owner.mutation(api.books.saveDraft, {
            ...draft,
            bookId,
            revision,
            title: "",
            targetPageCount: count,
            pagePlan: Array.from({ length: count }, () => ({
              caption: "",
              scene: "",
            })),
          });
        // A short draft stays editable.
        await resize(7, 0);
        await expect(reserve()).rejects.toThrow("page minimum");
        await expect(
          owner.mutation(api.billing.preview, { bookId }),
        ).rejects.toThrow("page minimum");
        await resize(8, 1);
        expect((await reserve()).cents).toBe(offers[plan].cents);
        // A planned preview can no longer add pages, so it can still be bought.
        const planned = await owner.mutation(api.books.create, brief);
        await t.run((ctx) =>
          ctx.db.patch("books", planned, {
            edition: "preview",
            status: "plan_ready",
          }),
        );
        const order = await owner.mutation(internal.billing.reserve, {
          bookId: planned,
          plan,
        });
        expect(order.cents).toBe(offers[plan].cents);
      } finally {
        floor.enforced = false;
      }
    },
  );
  async function paidBook(plan: "mini" | "plus" | "pro") {
    const fixture = checkout();
    const { owner, t } = fixture;
    if (plan === "mini") {
      calls.narrate.mockResolvedValueOnce({
        value: "A story",
        firstDraft: "Draft",
        usage: estimate(models.text, 12, 24),
      });
      calls.storyboard.mockResolvedValueOnce({
        value: Array.from({ length: offers.mini.pages }, (_, i) => ({
          pageNumber: i + 1,
          layout: "single",
          vignettes: [{ ...panel, vignetteId: i + 1 + "a" }],
        })),
        usage: estimate(models.text, 10, 20),
      });
    }
    const bookId = await owner.mutation(
      api.books.create,
      plan === "mini" ? miniBrief : brief,
    );
    const order = await owner.mutation(internal.billing.reserve, {
      bookId,
      plan,
      locale: plan === "plus" ? "es" : "en",
    });
    const ids = { orderId: order._id, sessionId: "cs_mini_test" };
    await t.mutation(internal.billing.bind, ids);
    await t.mutation(internal.billing.settle, {
      ...ids,
      bookId,
      plan,
      orgId: order.workspaceId,
      currency: "eur",
      cents: order.cents,
      paid: true,
    });
    return {
      ...fixture,
      bookId,
      orderId: order._id,
      get: () => owner.query(api.books.get, { bookId }),
    };
  }
  test.each(["mini", "plus", "pro"] as const)(
    "sends one localized email on first delivery of %s",
    async (plan) => {
      const mock = vi.fn().mockImplementation(async () =>
        Response.json({
          success: true,
          data: { emails: [{ email: "queued-id" }] },
        }),
      );
      vi.stubGlobal("fetch", mock);
      vi.stubEnv("PLUNK_TEST_MODE", "false");
      vi.stubEnv("PLUNK_API_KEY", "test");
      vi.stubEnv("PLUNK_FROM_EMAIL", "books@example.com");
      vi.stubEnv("APP_ORIGIN", "https://example.com");
      try {
        const { owner, t, bookId, orderId, flush, get } = await paidBook(plan);
        await flush();
        if (plan !== "mini") {
          expect((await get())?.book.status).toBe(
            "awaiting_character_approval",
          );
          await owner.mutation(api.books.characters, {
            bookId,
            approve: true,
            descriptions: cast.map(({ description, slug }) => ({
              description,
              slug,
            })),
          });
          await flush();
          expect(mock).not.toHaveBeenCalled();
          await owner.mutation(api.books.approve, {
            bookId,
            stage: "storyboard",
            drafts: false,
          });
          await flush();
        }
        const story = await get();
        if (!story) throw Error("missing book");
        expect(story.book).toMatchObject({
          status: "ready",
          edition: plan,
          redraws: offers[plan].redraws,
        });
        expect(story.latest?.status).toBe("ready");
        expect(story.characters[0]?.approved).toBe(true);
        expect(mock).toHaveBeenCalledTimes(1);
        const request = mock.mock.calls[0]?.[1];
        const message = JSON.parse(request.body);
        expect(message.to).toBe("ana@example.com");
        expect(message.subject).toBe(
          plan === "plus"
            ? "Tu cuento de Embota está listo"
            : "Your Embota book is ready",
        );
        expect(message.body).toContain(
          "https://example.com/app/books/" + bookId,
        );
        expect(request.headers["Idempotency-Key"]).toBe(
          "embota-ready/" + bookId,
        );
        expect(message.subject).not.toContain(cast[0]?.name);
        await t.action(internal.delivery.send, { orderId });
        if (plan === "mini") {
          expect(story.pages).toHaveLength(offers.mini.pages);
          expect(story.book.coverKey).toBeTruthy();
          const first = story.pages[0];
          if (!first?.version) throw Error("missing artwork");
          const versionId = first.version._id;
          await t.run(async (ctx) => {
            await ctx.db.patch("pageVersions", versionId, {
              qaIssues: ["internal"],
            });
            await ctx.db.patch("books", bookId, { coverIssues: ["internal"] });
          });
          expect((await get())?.pages[0]?.version?.qaIssues).toEqual([]);
          expect((await get())?.book.coverIssues).toEqual([]);
          const history = await owner.query(api.books.history, {
            pageId: first._id,
            paginationOpts,
          });
          expect(history.page[0]?.qaIssues).toEqual([]);
          await owner.mutation(api.books.savePages, {
            bookId,
            revision: story.book.revision,
            pages: story.pages.map(
              ({ _id, pageNumber, layout, vignettes }) => ({
                id: _id,
                pageNumber,
                layout,
                vignettes: vignettes.map((v) => ({
                  ...v,
                  bubbleText: "¡Luz!",
                })),
              }),
            ),
          });
          await owner.mutation(api.books.run, {
            bookId,
            action: { kind: "cover" },
          });
          await flush();
          expect((await get())?.book.redraws).toBe(0);
          await owner.mutation(api.books.run, {
            bookId,
            action: { kind: "export", format: "digital" },
          });
          await flush();
        }
        expect(mock).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
  test("retries a transient mail failure with the same book delivery key", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error("offline"))
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          data: { emails: [{ email: "queued-id" }] },
        }),
      );
    vi.stubEnv("PLUNK_TEST_MODE", "false");
    vi.stubEnv("PLUNK_API_KEY", "test");
    vi.stubEnv("PLUNK_FROM_EMAIL", "books@example.com");
    vi.stubEnv("APP_ORIGIN", "https://example.com");
    vi.stubGlobal("fetch", send);
    try {
      const { flush, orders, bookId } = await paidBook("mini");
      await flush();
      expect(send).toHaveBeenCalledTimes(2);
      for (const [, request] of send.mock.calls) {
        expect(request.headers["Idempotency-Key"]).toBe(
          "embota-ready/" + bookId,
        );
      }
      expect((await orders())[0]?.readyEmail).toBe("sent");
    } finally {
      vi.unstubAllGlobals();
    }
  });
  test("a failed Mini sends nothing and a successful retry respects test mode", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    vi.stubEnv("PLUNK_TEST_MODE", "true");
    const draw = calls.illustrate.getMockImplementation();
    try {
      calls.illustrate.mockRejectedValue(Error("blocked"));
      const { owner, bookId, flush, get, orders } = await paidBook("mini");
      await flush();
      expect((await get())?.book.status).toBe("failed");
      expect((await orders())[0]?.readyEmail).toBeUndefined();
      if (!draw) throw Error("missing mock");
      calls.illustrate.mockImplementation(draw);
      await owner.mutation(api.books.run, {
        bookId,
        action: { kind: "retry" },
      });
      await flush();
      expect((await orders())[0]?.readyEmail).toBe("test");
      expect(mock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  test.each(["studio", "storybook", "redraws", "upgrade"] as const)(
    "rejects %s before opening checkout",
    async (plan) => {
      const { owner } = checkout();
      const bookId = await owner.mutation(api.books.create, brief);
      await expect(
        owner.action(api.checkout.open, { bookId, plan }),
      ).rejects.toThrow("not on sale");
      expect(stripeApi.create).not.toHaveBeenCalled();
    },
  );
  test.each(["mini", "plus", "pro"] as const)(
    "checks %s page limits on purchase and after payment",
    async (plan) => {
      const { owner, t } = checkout();
      const count = offers[plan].pages;
      const bookId = await owner.mutation(api.books.create, {
        ...(plan === "mini" ? miniBrief : brief),
        targetPageCount: count,
      });
      const reserve = () =>
        owner.mutation(internal.billing.reserve, { bookId, plan });
      if (offers[plan].onSale) {
        await t.run((ctx) =>
          ctx.db.patch("books", bookId, { targetPageCount: count + 1 }),
        );
        await expect(reserve()).rejects.toThrow("page limit");
        await t.run((ctx) =>
          ctx.db.patch("books", bookId, { targetPageCount: count }),
        );
        expect((await reserve()).cents).toBe(offers[plan].cents);
      }
      await t.run((ctx) =>
        ctx.db.patch("books", bookId, {
          edition: plan,
          status: "ready",
          pendingOrder: undefined,
        }),
      );
      const print = () =>
        owner.mutation(api.books.run, {
          bookId,
          action: { kind: "export", format: "print" },
        });
      if (!offers[plan].print)
        await expect(print()).rejects.toThrow("requires Pro");
      const workspaceId = await owner.mutation(api.workspaces.ensure, {});
      const id = await t.run((ctx) =>
        ctx.db.insert("pages", {
          ...pages[0],
          bookId,
          workspaceId,
          createdBy: "user_ana",
          versionCount: 0,
          status: "pending",
          updatedAt: Date.now(),
        }),
      );
      await expect(
        owner.mutation(api.books.savePages, {
          bookId,
          revision: 0,
          pages: Array.from({ length: count + 1 }, (_, i) => ({
            ...pages[0],
            id,
            pageNumber: i + 1,
          })),
        }),
      ).rejects.toThrow("page limit");
    },
  );
  test("old Studio books still permit illustrated drafts", async () => {
    const { user, t, flush } = setup();
    const bookId = await user.mutation(api.books.create, brief);
    await flush();
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, { edition: "studio", redraws: 10 }),
    );
    await user.mutation(api.books.characters, {
      bookId,
      approve: true,
      descriptions: cast.map(({ slug, description }) => ({
        slug,
        description,
      })),
    });
    await flush();
    await user.mutation(api.books.approve, {
      bookId,
      stage: "storyboard",
      drafts: true,
    });
    await flush();
    expect((await user.query(api.books.get, { bookId }))?.book).toMatchObject({
      status: "reviewing_drafts",
      redraws: 10,
    });
  });
  function production() {
    vi.stubEnv("CONVEX_SITE_URL", productionSite);
    vi.stubEnv("APP_ORIGIN", "https://embota.com");
    vi.stubEnv("STRIPE_SECRET_KEY", "rk_live_offline");
    vi.stubEnv("STRIPE_ACCOUNT_ID", "acct_offline");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_offline");
    vi.stubEnv("STRIPE_LIVE_ENABLED", "true");
    vi.stubEnv("R2_BUCKET", "embota-prd");
    for (const name of [
      "R2_ACCOUNT_ID",
      "R2_ACCESS_KEY_ID",
      "R2_SECRET_ACCESS_KEY",
      "OPENAI_API_KEY",
      "GOOGLE_CLOUD_PROJECT",
      "VERTEX_FEDERATION",
    ])
      vi.stubEnv(name, "offline");
  }
  test("production without generation credentials keeps drafts editable and trials unused", async () => {
    production();
    vi.stubEnv("VERTEX_FEDERATION", undefined);
    const { owner, t } = group();
    const bookId = await owner.mutation(api.books.create, brief);
    await expect(
      owner.mutation(api.billing.preview, { bookId }),
    ).rejects.toThrow("unavailable");
    await expect(
      owner.action(api.checkout.open, { bookId, plan: "plus" }),
    ).rejects.toThrow("unavailable");
    expect(await owner.query(api.billing.options, {})).toMatchObject({
      used: false,
      generationReady: false,
      checkout: "unavailable",
    });
    expect(await t.run((ctx) => ctx.db.query("orders").first())).toBeNull();
    expect((await owner.query(api.books.get, { bookId }))?.book.status).toBe(
      "draft",
    );
  });
  test("live credentials require a production deployment, a separate account and explicit activation", async () => {
    production();
    const { owner } = group();
    await owner.mutation(api.books.create, brief);
    const mode = async () =>
      (await owner.query(api.billing.options, {})).checkout;
    expect(await mode()).toBe("live");
    vi.stubEnv("STRIPE_LIVE_ENABLED", undefined);
    expect(await mode()).toBe("unavailable");
    vi.stubEnv("STRIPE_ACCOUNT_ID", "acct_1UomRiKooh0iv7XT");
    expect(stripeConfig()).toBeNull();
    vi.stubEnv("STRIPE_ACCOUNT_ID", "acct_offline");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_offline");
    expect(stripeConfig()).toBeNull();
    vi.stubEnv("STRIPE_SECRET_KEY", "rk_live_offline");
    vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
    expect(stripeConfig()).toBeNull();
  });
  test.each([false, true])(
    "signed Checkout events in live mode %s wait for payment and handle duplicates",
    async (live) => {
      if (live) production();
      const key = live ? "rk_live_offline" : "sk_test_offline";
      const secret = "whsec_offline";
      vi.stubEnv("STRIPE_SECRET_KEY", key);
      vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
      const { owner, t, flush } = group();
      const bookId = await owner.mutation(api.books.create, brief);
      const plan = "pro" as const;
      const order = await owner.mutation(internal.billing.reserve, {
        bookId,
        plan,
      });
      await t.mutation(internal.billing.bind, {
        orderId: order._id,
        sessionId: "cs_test_session",
      });
      const stripe = new Stripe(key);
      async function deliver(
        id: string,
        paid: boolean,
        valid = true,
        mode = live,
      ) {
        const payload = JSON.stringify({
          id,
          object: "event",
          created: Math.floor(Date.now() / 1000),
          livemode: mode,
          type: paid
            ? "checkout.session.async_payment_succeeded"
            : "checkout.session.completed",
          data: {
            object: {
              id: "cs_test_session",
              object: "checkout.session",
              mode: "payment",
              payment_status: paid ? "paid" : "unpaid",
              client_reference_id: order._id,
              amount_subtotal: 999,
              amount_total: 999,
              currency: "eur",
              livemode: mode,
              metadata: {
                app: "embota",
                bookId,
                orgId: order.workspaceId,
                orderId: order._id,
                plan,
              },
            },
          },
        });
        const signature = stripe.webhooks.generateTestHeaderString({
          payload,
          secret: valid ? secret : "wrong",
        });
        return t.fetch("/stripe/webhook", {
          method: "POST",
          headers: { "stripe-signature": signature },
          body: payload,
        });
      }
      expect((await deliver("evt_invalid", true, false)).status).toBe(400);
      expect((await deliver("evt_wrong_mode", true, true, !live)).status).toBe(
        200,
      );
      expect((await deliver("evt_wait", false)).status).toBe(200);
      expect((await owner.query(api.books.get, { bookId }))?.book.edition).toBe(
        "unpaid",
      );
      expect((await deliver("evt_paid", true)).status).toBe(200);
      expect((await deliver("evt_paid", true)).status).toBe(200);
      await flush();
      expect(
        (await owner.query(api.books.get, { bookId }))?.book,
      ).toMatchObject({
        edition: "pro",
        redraws: 3,
        status: "awaiting_character_approval",
      });
      expect(calls.illustrate).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 4; i++)
        calls.illustrate.mockRejectedValueOnce(Error("429"));
      await owner.mutation(api.books.characters, {
        bookId,
        approve: false,
        descriptions: cast.map(({ description, slug }) => ({
          description,
          slug,
        })),
      });
      await flush();
      expect(
        (await owner.query(api.books.get, { bookId }))?.book,
      ).toMatchObject({
        status: "failed",
        redraws: 3,
      });
      await owner.mutation(api.books.run, {
        bookId,
        action: { kind: "retry" },
      });
      await flush();
      expect(
        (await owner.query(api.books.get, { bookId }))?.book,
      ).toMatchObject({
        status: "awaiting_character_approval",
        redraws: 2,
      });
    },
  );
  test("a signed pack checkout without a book grants once, even on replay", async () => {
    const { owner, orders, t } = checkout();
    stripeApi.create.mockImplementationOnce(async (input) => ({
      id: "cs_pack",
      livemode: false,
      metadata: input.metadata,
      amount_subtotal: 99,
      amount_total: 99,
      currency: "eur",
      status: "open",
      url: "https://checkout.stripe.com/test",
    }));
    await owner.action(api.checkout.open, { plan: "redraws_5" });
    const [order] = await orders();
    expect(order.bookId).toBeUndefined();
    const metadata = stripeApi.create.mock.lastCall?.[0].metadata;
    const payload = JSON.stringify({
      id: "evt_pack",
      type: "checkout.session.completed",
      livemode: false,
      object: "event",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: order.sessionId,
          object: "checkout.session",
          mode: "payment",
          payment_status: "paid",
          client_reference_id: order._id,
          amount_subtotal: 99,
          amount_total: 99,
          currency: "eur",
          livemode: false,
          metadata,
        },
      },
    });
    const signature = new Stripe(
      "sk_test_offline",
    ).webhooks.generateTestHeaderString({ payload, secret: "whsec_offline" });
    for (let i = 0; i < 2; i++)
      expect(
        (
          await t.fetch("/stripe/webhook", {
            method: "POST",
            headers: { "stripe-signature": signature },
            body: payload,
          })
        ).status,
      ).toBe(200);
    expect((await orders())[0].status).toBe("paid");
    expect((await owner.query(api.billing.options, {})).packBalance).toBe(5);
    expect(await t.run((ctx) => ctx.db.query("books").first())).toBeNull();
  });
  test("promotion codes settle free and discounted orders and reject mismatched amounts", async () => {
    const { owner, open, orders, t, flush } = checkout();
    const bookId = await owner.mutation(api.books.create, brief);
    await open(bookId);
    expect(stripeApi.create.mock.lastCall?.[0]).toMatchObject({
      allow_promotion_codes: true,
    });
    const [freeOrder] = await orders();
    const freeMetadata = stripeApi.create.mock.lastCall?.[0].metadata;

    // Reopening a session after a 100%-off promo code is applied still validates.
    stripeApi.retrieve.mockResolvedValueOnce({
      id: freeOrder.sessionId,
      livemode: false,
      metadata: freeMetadata,
      amount_subtotal: 999,
      amount_total: 0,
      total_details: { amount_discount: 999 },
      currency: "eur",
      status: "open",
      url: "https://checkout.stripe.com/free-reopen",
    });
    expect(await open(bookId)).toBe("https://checkout.stripe.com/free-reopen");

    const sign = (payload: string) =>
      new Stripe("sk_test_offline").webhooks.generateTestHeaderString({
        payload,
        secret: "whsec_offline",
      });
    const send = (id: string, object: Record<string, unknown>) => {
      const payload = JSON.stringify({
        id,
        type: "checkout.session.completed",
        livemode: false,
        object: "event",
        created: Math.floor(Date.now() / 1000),
        data: { object },
      });
      return t.fetch("/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": sign(payload) },
        body: payload,
      });
    };

    // no_payment_required with a non-zero total must not settle.
    expect(
      (
        await send("evt_bad_npr", {
          id: freeOrder.sessionId,
          object: "checkout.session",
          mode: "payment",
          payment_status: "no_payment_required",
          client_reference_id: freeOrder._id,
          amount_subtotal: 999,
          amount_total: 500,
          total_details: { amount_discount: 499 },
          currency: "eur",
          livemode: false,
          metadata: freeMetadata,
        })
      ).status,
    ).toBe(200);
    expect((await orders())[0].status).toBe("pending");

    // Discounted total without matching total_details.amount_discount is rejected.
    await expect(
      send("evt_bad_discount", {
        id: freeOrder.sessionId,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        client_reference_id: freeOrder._id,
        amount_subtotal: 999,
        amount_total: 500,
        total_details: { amount_discount: 0 },
        currency: "eur",
        livemode: false,
        metadata: freeMetadata,
      }),
    ).resolves.toHaveProperty("status", 500);
    expect((await orders())[0].status).toBe("pending");

    // 100%-off promotion code settles once and starts generation.
    for (let i = 0; i < 2; i++)
      expect(
        (
          await send("evt_free_pro", {
            id: freeOrder.sessionId,
            object: "checkout.session",
            mode: "payment",
            payment_status: "no_payment_required",
            client_reference_id: freeOrder._id,
            amount_subtotal: 999,
            amount_total: 0,
            total_details: { amount_discount: 999 },
            currency: "eur",
            livemode: false,
            metadata: freeMetadata,
          })
        ).status,
      ).toBe(200);
    await flush();
    expect((await orders())[0]).toMatchObject({
      status: "paid",
      cents: 999,
      paidCents: 0,
    });
    expect((await owner.query(api.books.get, { bookId }))?.book).toMatchObject({
      edition: "pro",
      redraws: 3,
      status: "awaiting_character_approval",
    });

    // Partial promotion code settles a Plus book and records paidCents.
    const plusBookId = await owner.mutation(api.books.create, {
      ...brief,
      targetPageCount: 10,
    });
    stripeApi.create.mockImplementationOnce(async (input) => ({
      id: "cs_plus_promo",
      livemode: false,
      metadata: input.metadata,
      amount_subtotal: offers.plus.cents,
      amount_total: offers.plus.cents,
      currency: "eur",
      status: "open",
      url: "https://checkout.stripe.com/plus-promo",
    }));
    await owner.action(api.checkout.open, {
      bookId: plusBookId,
      plan: "plus",
    });
    const plusOrder = (await orders()).at(-1);
    const plusMetadata = stripeApi.create.mock.lastCall?.[0].metadata;
    expect(
      (
        await send("evt_half_plus", {
          id: plusOrder?.sessionId,
          object: "checkout.session",
          mode: "payment",
          payment_status: "paid",
          client_reference_id: plusOrder?._id,
          amount_subtotal: 499,
          amount_total: 249,
          total_details: { amount_discount: 250 },
          currency: "eur",
          livemode: false,
          metadata: plusMetadata,
        })
      ).status,
    ).toBe(200);
    expect((await orders()).at(-1)).toMatchObject({
      status: "paid",
      cents: 499,
      paidCents: 249,
    });

    // Canceling a session after a promo code was applied expires it cleanly.
    const cancelBookId = await owner.mutation(api.books.create, brief);
    await open(cancelBookId);
    const cancelOrder = (await orders()).at(-1);
    const cancelMetadata = stripeApi.create.mock.lastCall?.[0].metadata;
    stripeApi.retrieve.mockResolvedValueOnce({
      id: cancelOrder?.sessionId,
      livemode: false,
      metadata: cancelMetadata,
      amount_subtotal: 999,
      amount_total: 0,
      total_details: { amount_discount: 999 },
      currency: "eur",
      status: "open",
    });
    expect(await open(cancelBookId, true)).toBeNull();
    expect((await orders()).at(-1)?.status).toBe("expired");

    // Out-of-range paidCents is rejected directly at settle.
    const invalidBookId = await owner.mutation(api.books.create, brief);
    await open(invalidBookId);
    const invalidOrder = (await orders()).at(-1);
    if (!invalidOrder?.sessionId) throw Error("Missing order");
    for (const badPaidCents of [-1, 1000])
      await expect(
        t.mutation(internal.billing.settle, {
          orderId: invalidOrder._id,
          sessionId: invalidOrder.sessionId,
          orgId: invalidOrder.workspaceId,
          bookId: invalidBookId,
          plan: "pro",
          cents: 999,
          paidCents: badPaidCents,
          currency: "eur",
          paid: true,
        }),
      ).rejects.toThrow("Checkout does not match order.");

    // A €0 settlement arriving after account deletion expires without refund_due.
    stripeApi.retrieve.mockResolvedValue({ status: "open" });
    await t.mutation(internal.workspaces.deleteAccount, { userId: "user_ana" });
    await t.mutation(internal.billing.settle, {
      orderId: invalidOrder._id,
      sessionId: invalidOrder.sessionId,
      orgId: invalidOrder.workspaceId,
      bookId: invalidBookId,
      plan: "pro",
      cents: 999,
      paidCents: 0,
      currency: "eur",
      paid: true,
    });
    expect((await orders()).at(-1)).toMatchObject({
      status: "expired",
      paidCents: 0,
    });
  });
  function checkout() {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_offline");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_offline");
    const people = group();
    const { owner, t } = people;
    const plan = "pro" as const;
    stripeApi.create.mockImplementation(async (input) => ({
      id: "cs_" + input.client_reference_id,
      livemode: false,
      metadata: input.metadata,
      amount_subtotal: 999,
      amount_total: 999,
      currency: "eur",
      status: "open",
      url: "https://checkout.stripe.com/test",
    }));
    const open = (bookId: Id<"books">, cancel = false) =>
      owner.action(api.checkout.open, { bookId, plan, cancel });
    const orders = () => t.run((ctx) => ctx.db.query("orders").collect());
    const pay = async (paid = true) => {
      const order = (await orders()).at(-1);
      if (!order?.sessionId) throw Error("Missing session");
      await t.mutation(internal.billing.settle, {
        orderId: order._id,
        sessionId: order.sessionId,
        orgId: order.workspaceId,
        bookId: order.bookId,
        plan,
        cents: order.cents,
        currency: "eur",
        paid,
      });
    };
    return { ...people, open, orders, pay };
  }
  test.each(["upgrade", "redraws"] as const)(
    "keeps a legacy %s order readable and settles it once",
    async (plan) => {
      const { owner, t } = checkout();
      const bookId = await owner.mutation(api.books.create, brief);
      const workspaceId = await owner.mutation(api.workspaces.ensure, {});
      const sessionId = "cs_legacy";
      const cents = offers[plan].cents;
      const orderId = await t.run(async (ctx) => {
        const id = await ctx.db.insert("orders", {
          workspaceId,
          actorId: "user_ana",
          bookId,
          plan,
          status: "pending",
          cents,
          sessionId,
        });
        await ctx.db.patch("books", bookId, {
          edition: "storybook",
          redraws: 0,
          pendingOrder: id,
        });
        return id;
      });
      expect((await owner.query(api.books.get, { bookId }))?.pendingPlan).toBe(
        plan,
      );
      for (let i = 0; i < 2; i++)
        await t.mutation(internal.billing.settle, {
          orderId,
          sessionId,
          orgId: workspaceId,
          bookId,
          plan,
          cents,
          currency: "eur",
          paid: true,
        });
      expect(
        (await owner.query(api.books.get, { bookId }))?.book,
      ).toMatchObject({
        edition: plan === "upgrade" ? "studio" : "storybook",
        redraws: offers[plan].redraws,
      });
      expect((await owner.query(api.billing.options, {})).packBalance).toBe(0);
    },
  );
  test("an interrupted checkout can be canceled or restarted at any time", async () => {
    vi.stubEnv("APP_ORIGIN", "https://example.com/ignored");
    const { owner, open, orders } = checkout();
    const bookId = await owner.mutation(api.books.create, brief);
    stripeApi.create.mockRejectedValueOnce(Error("Stripe is down"));
    await expect(open(bookId)).rejects.toThrow("Stripe is down");
    expect((await owner.query(api.books.get, { bookId }))?.pendingPlan).toBe(
      "pro",
    );
    expect(await open(bookId, true)).toBeNull();
    expect(await open(bookId, true)).toBeNull();
    expect((await orders()).map((o) => o.status)).toEqual(["expired"]);
    expect(stripeApi.create).toHaveBeenCalledTimes(1);

    stripeApi.create.mockRejectedValueOnce(Error("Stripe is down"));
    await expect(open(bookId)).rejects.toThrow("Stripe is down");
    vi.setSystemTime(Date.now() + 24 * 3_600_000);
    expect(await open(bookId)).toContain("checkout.stripe.com");
    expect((await orders()).map((o) => o.status)).toEqual([
      "expired",
      "expired",
      "pending",
    ]);
    expect(stripeApi.create.mock.lastCall?.[0]).toMatchObject({
      cancel_url: "https://example.com/app/books/" + bookId,
    });
    vi.stubEnv("APP_ORIGIN", undefined);
  });
  test("any member can pay and only the buyer or the library owner can cancel", async () => {
    const { owner, admin, member, orders, pay } = checkout();
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "Family",
    });
    for (const [who, email, role] of [
      [admin, "leo@example.com", "admin"],
      [member, "sam@example.com", "member"],
    ] as const) {
      const { token } = await owner.action(api.invitations.invite, {
        workspaceId,
        request: { email, role },
        sendEmail: false,
      });
      await who.mutation(api.invitations.accept, { token });
    }
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      workspaceId,
    });
    const open = (who: typeof owner, cancel = false) =>
      who.action(api.checkout.open, { bookId, plan: "pro", cancel });
    const state = async (who: typeof owner) => {
      const story = await who.query(api.books.get, { bookId });
      return [story?.pendingPlan, story?.buyer, story?.canCancelCheckout];
    };
    await open(member);
    expect(await state(member)).toEqual(["pro", true, true]);
    expect(await state(admin)).toEqual(["pro", false, false]);
    expect(await state(owner)).toEqual(["pro", false, true]);
    await expect(open(owner)).rejects.toThrow("current checkout");
    await expect(open(admin, true)).rejects.toThrow("started this checkout");
    stripeApi.retrieve.mockImplementation(async (id: string) => {
      const order = (await orders()).at(-1);
      return {
        id,
        livemode: false,
        metadata: { orderId: order?._id },
        amount_subtotal: 999,
        amount_total: 999,
        currency: "eur",
        status: "open",
      };
    });
    await open(owner, true);
    expect(stripeApi.expire).toHaveBeenCalledTimes(1);
    await pay(false);
    await open(member);
    await pay();
    expect((await orders()).map((o) => [o.actorId, o.status])).toEqual([
      ["user_sam", "expired"],
      ["user_sam", "paid"],
    ]);
    expect((await owner.query(api.books.get, { bookId }))?.book.edition).toBe(
      "pro",
    );
  });
  test("a workspace stays open during checkout and closes after it is canceled", async () => {
    const { owner, open, pay } = checkout();
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "Family",
    });
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      workspaceId,
    });
    await open(bookId);
    const close = () =>
      owner.mutation(api.workspaces.remove, {
        workspaceId,
        confirmation: "Family",
      });
    await expect(close()).rejects.toThrow("open checkout");
    await pay(false);
    await close();
  });
  test("deleting an account stops its checkout and flags a late payment for refund", async () => {
    const { t, owner, open, orders, pay, flush } = checkout();
    const paid = await owner.mutation(api.books.create, brief);
    await open(paid);
    stripeApi.retrieve.mockResolvedValue({ status: "open" });
    await t.mutation(internal.workspaces.deleteAccount, { userId: "user_ana" });
    // The payment can arrive before the books are frozen.
    await pay();
    await flush();
    expect((await orders()).map((o) => o.status)).toEqual(["refund_due"]);
    expect(calls.narrate).not.toHaveBeenCalled();
    expect(await t.run((ctx) => ctx.db.get("books", paid))).toBeNull();

    const next = checkout();
    const bookId = await next.owner.mutation(api.books.create, brief);
    await next.open(bookId);
    await next.t.mutation(internal.workspaces.deleteAccount, {
      userId: "user_ana",
    });
    await next.flush();
    const [order] = await next.orders();
    expect(stripeApi.expire).toHaveBeenCalledWith(order?.sessionId);
    await next.pay(false);
    expect((await next.orders()).map((o) => o.status)).toEqual(["expired"]);
  });
  test("an interrupted deletion resumes and leaves live books alone", async () => {
    const { t, user, flush } = setup();
    const bookId = await user.mutation(api.books.create, brief);
    const kept = await user.mutation(api.books.create, brief);
    await flush();
    const stored = images.size;
    calls.clear.mockRejectedValueOnce(Error("R2 is down"));
    await user.mutation(api.assets.remove, { bookId });
    await flush();
    const book = await t.run((ctx) => ctx.db.get("books", bookId));
    if (!book) throw Error("Expected the interrupted deletion");
    expect(book.status).toBe("deleting");
    await t.action(internal.assets.purge, {
      workspaceId: book.workspaceId,
      bookId: kept,
    });
    expect(images.size).toBe(stored);
    await t.mutation(internal.assets.resume, {});
    await flush();
    expect(await t.run((ctx) => ctx.db.get("books", bookId))).toBeNull();
    expect(await user.query(api.books.get, { bookId: kept })).toBeTruthy();
    expect(images.size).toBe(stored / 2);
  });
  test("closing an account removes every book of a large library", async () => {
    const { t, user, flush } = setup();
    const workspaceId = await user.mutation(api.workspaces.ensure, {});
    await t.run(async (ctx) => {
      for (let i = 0; i < 60; i++)
        await ctx.db.insert("books", {
          ...brief,
          workspaceId,
          createdBy: "user_1",
          updatedBy: "user_1",
          title: "Book " + i,
          status: "draft",
          createdAt: 0,
          updatedAt: i % 7,
          sheetVersion: 0,
          totalCostMicros: 0,
          revision: 0,
        });
    });
    await t.mutation(internal.workspaces.deleteAccount, { userId: "user_1" });
    await flush();
    expect(await t.run((ctx) => ctx.db.query("books").collect())).toEqual([]);
  });
  test("email delivery is opt-in and reports failure without losing the manual link", async () => {
    const { owner, member } = group();
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "Family books",
    });
    const send = (email: string) =>
      owner.action(api.invitations.invite, {
        workspaceId,
        request: { email, role: "member" },
        sendEmail: true,
      });
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          data: { emails: [{ email: "queued-id" }] },
        }),
      )
      .mockRejectedValueOnce(Error("offline"));
    vi.stubGlobal("fetch", mock);
    vi.stubEnv("PLUNK_TEST_MODE", "true");
    vi.stubEnv("PLUNK_API_KEY", "test");
    vi.stubEnv("PLUNK_FROM_EMAIL", "books@example.com");
    vi.stubEnv("APP_ORIGIN", "https://example.com");
    try {
      expect(await owner.query(api.invitations.emailEnabled, {})).toBe(false);
      await expect(send("leo@example.com")).rejects.toThrow("delivery is off");
      expect(mock).not.toHaveBeenCalled();
      vi.stubEnv("PLUNK_TEST_MODE", "false");
      const sent = await send("leo@example.com");
      expect(sent.delivery).toBe("sent");
      expect(mock.mock.calls[0][1].body).toContain(
        "https://example.com/app/invitations#" + sent.token,
      );
      const failed = await send("sam@example.com");
      expect(failed.delivery).toBe("failed");
      expect(
        (
          await owner.query(api.invitations.pending, {
            workspaceId,
            paginationOpts,
          })
        ).page
          .map((i) => i.deliveryState)
          .sort(),
      ).toEqual(["failed", "sent"]);
      expect(
        await member.mutation(api.invitations.preview, { token: failed.token }),
      ).toEqual({ role: "member", name: "Family books" });
      await member.mutation(api.invitations.accept, { token: failed.token });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
  test("invitations bind a verified recipient, rotate and expire, and cannot restore access", async () => {
    const { owner, member, person } = group();
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "Picture books",
    });
    const request = { email: "sam@example.com", role: "member" } as const;
    const args = { workspaceId, request, sendEmail: false };
    const first = await owner.action(api.invitations.invite, args);
    expect(first.delivery).toBe("manual");
    const list = async () =>
      (
        await owner.query(api.invitations.pending, {
          workspaceId,
          paginationOpts,
        })
      ).page;
    const pending = (await list())[0];
    await expect(owner.action(api.invitations.invite, args)).rejects.toThrow();
    await expect(
      person("sam", false).mutation(api.invitations.accept, {
        token: first.token,
      }),
    ).rejects.toThrow("Verify");
    await expect(
      person("eve").mutation(api.invitations.accept, { token: first.token }),
    ).rejects.toThrow();
    const replacement = await owner.action(api.invitations.invite, {
      ...args,
      request: { inviteId: pending.inviteId },
    });
    expect(replacement.token).not.toBe(first.token);
    await expect(
      member.mutation(api.invitations.accept, { token: first.token }),
    ).rejects.toThrow();
    await owner.mutation(api.invitations.revoke, {
      workspaceId,
      inviteId: (await list())[0].inviteId,
    });
    await expect(
      member.mutation(api.invitations.accept, { token: replacement.token }),
    ).rejects.toThrow();
    const { token } = await owner.action(api.invitations.invite, args);
    await member.mutation(api.invitations.accept, { token });
    expect(await member.query(api.workspaces.current, {})).toMatchObject({
      workspaceId,
      role: "member",
    });
    expect(await list()).toHaveLength(0);
    await owner.mutation(api.workspaces.removeMember, {
      workspaceId,
      targetUserId: "user_sam",
    });
    await expect(
      member.mutation(api.invitations.accept, { token }),
    ).rejects.toThrow();
    await expect(
      member.mutation(api.workspaces.select, { workspaceId }),
    ).rejects.toThrow();
    const expiring = await owner.action(api.invitations.invite, args);
    const now = Date.now();
    try {
      vi.setSystemTime(expiring.expiresAt + 1);
      await expect(
        member.mutation(api.invitations.accept, { token: expiring.token }),
      ).rejects.toThrow();
    } finally {
      vi.setSystemTime(now);
    }
  });
  test("workspace isolation, admin boundaries, role changes and ownership transfer", async () => {
    const { owner, admin, member, person, flush } = group();
    const personal = await owner.mutation(api.workspaces.ensure, {});
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "The library",
    });
    const invite = async (
      email: string,
      role: "member" | "admin",
      by = owner,
    ) =>
      by.action(api.invitations.invite, {
        workspaceId,
        request: { email, role },
        sendEmail: false,
      });
    const join = async (
      who: typeof owner,
      email: string,
      role: "admin" | "member",
      by = owner,
    ) => {
      const { token } = await invite(email, role, by);
      await who.mutation(api.invitations.accept, { token });
    };
    await join(admin, "leo@example.com", "admin");
    await join(member, "sam@example.com", "member", admin);
    await expect(invite("eve@example.com", "admin", admin)).rejects.toThrow();
    await expect(invite("eve@example.com", "member", member)).rejects.toThrow();
    await expect(
      admin.mutation(api.workspaces.changeRole, {
        workspaceId,
        targetUserId: "user_sam",
        role: "admin",
      }),
    ).rejects.toThrow();
    await expect(
      member.mutation(api.workspaces.rename, { workspaceId, name: "No" }),
    ).rejects.toThrow();
    await admin.mutation(api.workspaces.rename, {
      workspaceId,
      name: "Our library",
    });
    expect(
      (
        await member.query(api.workspaces.members, {
          workspaceId,
          paginationOpts,
        })
      ).page.every((m) => !m.email),
    ).toBe(true);
    await expect(
      member.mutation(api.books.create, { ...brief, workspaceId: personal }),
    ).rejects.toThrow("Library unavailable");
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      workspaceId,
    });
    await flush();
    expect(
      (await member.query(api.books.get, { bookId }))?.book.createdBy,
    ).toBe("user_ana");
    await expect(
      member.mutation(api.assets.remove, { bookId }),
    ).rejects.toThrow();
    expect(await person("eve").query(api.books.get, { bookId })).toBeNull();
    const pending = await invite("eve@example.com", "member", admin);
    await owner.mutation(api.workspaces.changeRole, {
      workspaceId,
      targetUserId: "user_leo",
      role: "member",
    });
    await expect(
      person("eve").mutation(api.invitations.accept, { token: pending.token }),
    ).rejects.toThrow();
    await expect(
      owner.mutation(api.workspaces.leave, { workspaceId }),
    ).rejects.toThrow();
    await owner.mutation(api.workspaces.transfer, {
      workspaceId,
      targetUserId: "user_sam",
    });
    await expect(
      owner.mutation(api.workspaces.remove, {
        workspaceId,
        confirmation: "Our library",
      }),
    ).rejects.toThrow();
    await admin.mutation(api.workspaces.leave, { workspaceId });
    expect(await admin.query(api.books.get, { bookId })).toBeNull();
    await expect(
      member.mutation(api.workspaces.remove, {
        workspaceId,
        confirmation: "Wrong",
      }),
    ).rejects.toThrow();
    await member.mutation(api.workspaces.remove, {
      workspaceId,
      confirmation: "Our library",
    });
    await flush();
    expect(await owner.query(api.books.get, { bookId })).toBeNull();
    expect(images.size).toBe(0);
  });
  test("an account owns up to three shared libraries and can join more", async () => {
    const { owner, member } = group();
    const create = (who: typeof owner, name: string) =>
      who.mutation(api.workspaces.create, { name });
    const { workspaceId } = await create(owner, "One");
    await create(owner, "Two");
    await create(owner, "Three");
    await expect(create(owner, "Four")).rejects.toThrow("up to 3");
    for (const name of ["A", "B", "C"]) await create(member, name);
    const { token } = await owner.action(api.invitations.invite, {
      workspaceId,
      request: { email: "sam@example.com", role: "member" },
      sendEmail: false,
    });
    await member.mutation(api.invitations.accept, { token });
    await expect(
      owner.mutation(api.workspaces.transfer, {
        workspaceId,
        targetUserId: "user_sam",
      }),
    ).rejects.toThrow("already owns 3");
    await owner.mutation(api.workspaces.remove, {
      workspaceId,
      confirmation: "One",
    });
    await create(owner, "Four");
  });
  test("a library has room for twelve people, with open invitations", async () => {
    const { owner, person } = group();
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "Everyone",
    });
    const invite = (name: string) =>
      owner.action(api.invitations.invite, {
        workspaceId,
        request: { email: name + "@example.com", role: "member" },
        sendEmail: false,
      });
    const used = (who = owner) =>
      who.query(api.invitations.usage, { workspaceId });
    const { token } = await invite("p1");
    const guest = person("p1");
    await guest.mutation(api.invitations.accept, { token });
    for (let i = 2; i <= 11; i++) await invite("p" + i);
    expect(await used()).toBe(12);
    expect(await used(guest)).toBeNull();
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await expect(invite("late")).rejects.toThrow("room for 12");
    const open = await owner.query(api.invitations.pending, {
      workspaceId,
      paginationOpts,
    });
    const inviteId = open.page[0]?.inviteId;
    if (!inviteId) throw Error("Missing invitation");
    // A new link for the same person needs no extra place.
    const { token: replaced } = await owner.action(api.invitations.invite, {
      workspaceId,
      request: { inviteId },
      sendEmail: false,
    });
    expect(replaced).toBeTruthy();
    expect(await used()).toBe(12);
    // An expired invitation gives its place back.
    vi.setSystemTime(Date.now() + 60 * 24 * 3_600_000);
    expect(await used()).toBe(2);
    await invite("late");
  });
  test("each library and book opens by its own link, whichever library was opened last", async () => {
    const { owner, member, person } = group();
    const personal = await owner.mutation(api.workspaces.ensure, {});
    const { workspaceId, slug } = await owner.mutation(api.workspaces.create, {
      name: "La familia García",
    });
    expect(slug).toBe("la-familia-garcia");
    const { token } = await owner.action(api.invitations.invite, {
      workspaceId,
      request: { email: "sam@example.com", role: "member" },
      sendEmail: false,
    });
    expect(await member.mutation(api.invitations.accept, { token })).toEqual({
      slug,
    });
    const shared = await owner.mutation(api.books.create, {
      ...brief,
      workspaceId,
    });
    const mine = await owner.mutation(api.books.create, brief);
    // The member last opened the personal library, then follows a shared link.
    await member.mutation(api.workspaces.select, {
      workspaceId: await member.mutation(api.workspaces.ensure, {}),
    });
    expect(await member.query(api.workspaces.current, {})).toMatchObject({
      personal: true,
    });
    expect(
      (await member.query(api.books.get, { bookId: shared }))?.library,
    ).toMatchObject({ slug, role: "member", personal: false });
    expect(await member.query(api.workspaces.get, { slug })).toMatchObject({
      workspaceId,
      name: "La familia García",
    });
    expect(await member.query(api.books.get, { bookId: mine })).toBeNull();
    // Two libraries stay open side by side, for example in two tabs.
    const ids = async (workspaceId: Id<"workspaceAccounts">) =>
      (
        await owner.query(api.books.list, { workspaceId, paginationOpts })
      ).page.map((b) => b._id);
    expect(await ids(workspaceId)).toEqual([shared]);
    expect(await ids(personal)).toEqual([mine]);
    // Opening a link only works for members.
    const eve = person("eve");
    expect(await eve.query(api.workspaces.get, { slug })).toBeNull();
    expect(await eve.query(api.books.get, { bookId: shared })).toBeNull();
    const own = (
      await owner.query(api.workspaces.list, { paginationOpts })
    ).page.find((l) => l.personal);
    if (!own) throw Error("Missing personal library");
    expect(
      await member.query(api.workspaces.get, { slug: own.slug }),
    ).toBeNull();
    // Losing access falls back to the personal library.
    await member.mutation(api.workspaces.select, { workspaceId });
    await member.mutation(api.workspaces.leave, { workspaceId });
    expect(await member.query(api.workspaces.get, { slug })).toBeNull();
    expect(await member.query(api.workspaces.current, {})).toMatchObject({
      personal: true,
    });
  });
  async function movable() {
    const people = group();
    const { owner, member, flush } = people;
    const personal = await owner.mutation(api.workspaces.ensure, {});
    const { workspaceId, slug } = await owner.mutation(api.workspaces.create, {
      name: "Family",
    });
    const { token } = await owner.action(api.invitations.invite, {
      workspaceId,
      request: { email: "sam@example.com", role: "member" },
      sendEmail: false,
    });
    await member.mutation(api.invitations.accept, { token });
    // The member writes a private book and later shares it.
    const bookId = await member.mutation(api.books.create, brief);
    const home = await member.mutation(api.workspaces.ensure, {});
    await flush();
    await member.mutation(api.books.characters, {
      bookId,
      approve: true,
      descriptions: cast.map(({ description, slug }) => ({
        description,
        slug,
      })),
    });
    await flush();
    await member.mutation(api.books.approve, {
      bookId,
      stage: "storyboard",
      drafts: false,
    });
    await flush();
    const files = () =>
      [...images.keys()].filter((key) => key.includes(bookId)).sort();
    const move = (who: typeof owner, workspaceId: Id<"workspaceAccounts">) =>
      who.action(api.moves.move, { bookId, workspaceId });
    return {
      ...people,
      personal,
      workspaceId,
      slug,
      home,
      bookId,
      files,
      move,
    };
  }
  test("a moved book is shared for reading and only its author can change it or take it back", async () => {
    const f = await movable();
    const { owner, member, bookId, workspaceId, home, files, move, t } = f;
    const original = files();
    expect(original.length).toBeGreaterThan(3);
    expect(await owner.query(api.books.get, { bookId })).toBeNull();
    await expect(move(owner, workspaceId)).rejects.toThrow("Book unavailable");
    await expect(move(member, f.personal)).rejects.toThrow(
      "Library unavailable",
    );
    expect(await move(member, workspaceId)).toBe(f.slug);
    const shared = await owner.query(api.books.get, { bookId });
    expect(shared).toMatchObject({
      canEdit: false,
      library: { slug: f.slug },
      book: { status: "ready", authorOnly: true },
    });
    expect(shared?.book).not.toHaveProperty("leftovers");
    expect((await member.query(api.books.get, { bookId }))?.canEdit).toBe(true);
    // Every saved path points to a file in the new library.
    const paths = await t.run(async (ctx) => {
      const versions = await ctx.db.query("pageVersions").collect();
      const people = await ctx.db.query("characters").collect();
      const exports = await ctx.db.query("bookExports").collect();
      for (const doc of [
        ...versions,
        ...people,
        ...exports,
        ...(await ctx.db.query("pages").collect()),
        ...(await ctx.db.query("usageEvents").collect()),
      ])
        expect(doc.workspaceId).toBe(workspaceId);
      return [
        (await ctx.db.get("books", bookId))?.coverKey,
        ...versions.flatMap((v) => [v.imageKey, ...v.referenceKeys]),
        ...people.map((c) => c.sheetImageKey),
        ...exports.map((e) => e.pdfKey),
      ].filter((key) => key !== undefined);
    });
    expect(paths.length).toBeGreaterThan(3);
    for (const key of paths) {
      expect(key).toContain(prefix({ workspaceId, bookId }));
      expect(images.has(key)).toBe(true);
    }
    const cover = shared?.book.coverKey;
    if (!cover) throw Error("Missing cover");
    await owner.action(api.assets.sign, { bookId, keys: [cover] });
    // The library owner reads. The author still edits.
    const card = async (who: typeof owner) =>
      (await who.query(api.books.list, { workspaceId, paginationOpts }))
        .page[0];
    expect(await card(owner)).toMatchObject({
      canEdit: false,
      canDelete: false,
      canMove: false,
    });
    expect(await card(member)).toMatchObject({
      canEdit: true,
      canDelete: true,
      canMove: true,
    });
    const recolor = (who: typeof owner) =>
      who.mutation(api.books.run, { bookId, action: { kind: "cover" } });
    await expect(recolor(owner)).rejects.toThrow("Ask the author");
    await expect(owner.mutation(api.assets.remove, { bookId })).rejects.toThrow(
      "Only the author",
    );
    await expect(move(owner, f.personal)).rejects.toThrow("Only the author");
    await recolor(member);
    await expect(move(member, home)).rejects.toThrow("Finish this book");
    await f.flush();
    // The cleanup leaves one copy of each file.
    expect(files().every((k) => k.startsWith(prefix({ workspaceId })))).toBe(
      true,
    );
    await move(member, home);
    expect(await owner.query(api.books.get, { bookId })).toBeNull();
    expect((await member.query(api.books.get, { bookId }))?.book).toMatchObject(
      { status: "ready", workspaceId: home },
    );
    await f.flush();
    expect(
      files().every((k) => k.startsWith(prefix({ workspaceId: home }))),
    ).toBe(true);
    expect(files().length).toBeGreaterThanOrEqual(original.length);
  });
  test("the author chooses who edits a moved book and keeps control of it", async () => {
    const {
      owner,
      admin,
      member,
      person,
      bookId,
      workspaceId,
      home,
      move,
      flush,
    } = await movable();
    const guest = person("eva");
    for (const [who, email, role] of [
      [admin, "leo@example.com", "admin"],
      [guest, "eva@example.com", "member"],
    ] as const) {
      const { token } = await owner.action(api.invitations.invite, {
        workspaceId,
        request: { email, role },
        sendEmail: false,
      });
      await who.mutation(api.invitations.accept, { token });
    }
    const choose = (who: typeof owner, editors: "everyone" | string[]) =>
      who.mutation(api.books.setEditors, { bookId, editors });
    const edits = (who: typeof owner) =>
      who
        .query(api.books.get, { bookId })
        .then((story) => [story?.canEdit, story?.canChooseEditors]);
    await expect(choose(member, "everyone")).rejects.toThrow("Only the author");
    await move(member, workspaceId);
    expect(await edits(member)).toEqual([true, true]);
    expect(await edits(admin)).toEqual([false, false]);
    await expect(choose(owner, "everyone")).rejects.toThrow("Only the author");
    await expect(choose(member, ["user_stranger"])).rejects.toThrow(
      "belong to this library",
    );

    // A chosen admin edits, but does not control the book.
    await choose(member, ["user_leo", "user_leo", "user_sam"]);
    expect(await edits(admin)).toEqual([true, false]);
    expect(await edits(guest)).toEqual([false, false]);
    expect(await edits(owner)).toEqual([false, false]);
    const card = (
      await admin.query(api.books.list, { workspaceId, paginationOpts })
    ).page[0];
    expect(card).toMatchObject({
      canEdit: true,
      canDelete: false,
      canMove: false,
    });
    await expect(admin.mutation(api.assets.remove, { bookId })).rejects.toThrow(
      "Only the author can delete",
    );
    await expect(move(admin, home)).rejects.toThrow("Library unavailable");
    await expect(choose(admin, [])).rejects.toThrow("Only the author");
    await admin.mutation(api.books.run, { bookId, action: { kind: "cover" } });
    await flush();

    await choose(member, "everyone");
    expect(await edits(guest)).toEqual([true, false]);
    await choose(member, []);
    expect(await edits(guest)).toEqual([false, false]);
    await expect(
      guest.mutation(api.books.run, { bookId, action: { kind: "cover" } }),
    ).rejects.toThrow("Ask the author");

    // Sharing again starts with the author only.
    await choose(member, "everyone");
    await move(member, home);
    await move(member, workspaceId);
    expect(await edits(guest)).toEqual([false, false]);

    // The owner takes over the setting when the author leaves.
    await member.mutation(api.workspaces.leave, { workspaceId });
    expect(await edits(owner)).toEqual([true, true]);
    await choose(owner, ["user_eva"]);
    expect(await edits(guest)).toEqual([true, false]);
    await flush();
  });
  test("a failed or interrupted move leaves the book and its files in place", async () => {
    const { member, bookId, workspaceId, home, files, move, flush, t } =
      await movable();
    const original = files();
    calls.copy.mockRejectedValueOnce(Error("R2 is down"));
    await expect(move(member, workspaceId)).rejects.toThrow("R2 is down");
    // A picture that appears during the copy stops the switch.
    calls.copy.mockImplementationOnce(async () => {
      await t.run((ctx) =>
        ctx.db.patch("books", bookId, {
          coverKey: prefix({ workspaceId: home, bookId }) + "cover/new.png",
        }),
      );
    });
    await expect(move(member, workspaceId)).rejects.toThrow("book changed");
    expect(
      (await member.query(api.books.get, { bookId }))?.library.personal,
    ).toBe(true);
    await flush();
    expect(files()).toEqual(original);
  });
  test("moving back at once cancels the first cleanup", async () => {
    const { member, bookId, workspaceId, home, files, move, flush } =
      await movable();
    const original = files();
    await move(member, workspaceId);
    await move(member, home);
    await move(member, workspaceId);
    await move(member, home);
    calls.clear.mockRejectedValueOnce(Error("R2 is down"));
    await flush();
    expect(files()).toEqual(original);
    expect((await member.query(api.books.get, { bookId }))?.book.status).toBe(
      "ready",
    );
  });
  test("the library owner takes over a moved book when its author leaves", async () => {
    const { owner, member, bookId, workspaceId, home, move, files, flush } =
      await movable();
    await move(member, workspaceId);
    await member.mutation(api.workspaces.leave, { workspaceId });
    await expect(move(member, home)).rejects.toThrow("Book unavailable");
    expect((await owner.query(api.books.get, { bookId }))?.canEdit).toBe(true);
    await owner.mutation(api.assets.remove, { bookId });
    await flush();
    expect(files()).toEqual([]);
  });
  test("deleting the author's account keeps a book that moved to a shared library", async () => {
    const { t, owner, member, bookId, workspaceId, move, files, flush } =
      await movable();
    await move(member, workspaceId);
    await t.mutation(internal.workspaces.deleteAccount, { userId: "user_sam" });
    await flush();
    expect((await owner.query(api.books.get, { bookId }))?.canEdit).toBe(true);
    expect(files().length).toBeGreaterThan(3);
    expect(
      files().every((k) => k.startsWith(prefix({ workspaceId, bookId }))),
    ).toBe(true);
  });
  test("a book that starts in a shared library stays there", async () => {
    const { owner, workspaceId, personal } = await movable();
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      workspaceId,
    });
    await expect(
      owner.action(api.moves.move, { bookId, workspaceId: personal }),
    ).rejects.toThrow("can’t move");
    await expect(
      owner.action(api.moves.move, { bookId, workspaceId }),
    ).rejects.toThrow("can’t move");
  });
  test("the Clerk deletion job transfers shared work to admins and purges empty teams", async () => {
    const { t, owner, admin, member, flush } = group();
    const { workspaceId: empty } = await owner.mutation(api.workspaces.create, {
      name: "Empty",
    });
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "Family",
    });
    for (const [who, email, role] of [
      [member, "sam@example.com", "member"],
      [admin, "leo@example.com", "admin"],
    ] as const) {
      const { token } = await owner.action(api.invitations.invite, {
        workspaceId,
        request: { email, role },
        sendEmail: false,
      });
      await who.mutation(api.invitations.accept, { token });
    }
    await t.mutation(internal.workspaces.deleteAccount, { userId: "user_ana" });
    await flush();
    expect(
      await t.run((ctx) => ctx.db.get("workspaceAccounts", empty)),
    ).toBeNull();
    expect(await admin.query(api.workspaces.current, {})).toMatchObject({
      workspaceId,
      role: "owner",
    });
    expect(
      (
        await admin.query(api.workspaces.members, {
          workspaceId,
          paginationOpts,
        })
      ).page,
    ).toHaveLength(2);
  });
  test("provisions one personal team per account and checks live team access", async () => {
    const { t, user, other } = setup();
    await expect(t.mutation(api.workspaces.ensure, {})).rejects.toThrow(
      "Sign in",
    );
    const first = await user.mutation(api.workspaces.ensure, {});
    expect(await user.mutation(api.workspaces.ensure, {})).toBe(first);
    expect(await other.mutation(api.workspaces.ensure, {})).not.toBe(first);
    const account = await t.run((ctx) =>
      ctx.db.get("workspaceAccounts", first),
    );
    if (!account) throw Error("Missing workspace");
    const owned = await t.run((ctx) =>
      client.listOwnedTeams(ctx, "user_1", paginationOpts),
    );
    expect(owned.page).toMatchObject([
      { personal: true, teamPublicId: account.teamPublicId },
    ]);
    await t.run((ctx) =>
      client.deleteTeam(ctx, "user_1", account.teamPublicId),
    );
    expect(
      await user.query(api.books.list, { workspaceId: first, paginationOpts }),
    ).toMatchObject({ page: [], isDone: true });
    await expect(user.mutation(api.books.create, brief)).rejects.toThrow(
      "Library unavailable",
    );
  });

  test("deleting an account removes only personal content and blocks stale sessions", async () => {
    const { t, user, other, flush } = setup();
    const personal = await user.mutation(api.workspaces.ensure, {});
    const mine = await user.mutation(api.books.create, brief);
    const theirs = await other.mutation(api.books.create, brief);
    await flush();
    const foreign = await other.query(api.books.get, { bookId: theirs });
    const sheet = foreign?.characters[0].sheetImageKey;
    if (!sheet) throw Error("Missing sheet");
    const shared = await t.run(async (ctx) => {
      const team = await client.createTeam(ctx, "user_2", "Family");
      await client.addMember(ctx, {
        teamId: team.teamId,
        userId: "user_1",
        role: "member",
      });
      const workspaceId = await ctx.db.insert("workspaceAccounts", {
        kind: { type: "shared" },
        createdBy: "user_2",
        teamPublicId: team.teamPublicId,
      });
      const bookId = await ctx.db.insert("books", {
        ...brief,
        workspaceId,
        createdBy: "user_1",
        updatedBy: "user_1",
        title: "Shared",
        status: "draft",
        createdAt: 0,
        updatedAt: 0,
        sheetVersion: 0,
        totalCostMicros: 0,
        revision: 0,
      });
      await ctx.db.insert("settings", {
        userId: "user_1",
        theme: "dark",
        updatedAt: 0,
      });
      return { workspaceId, bookId };
    });
    const key = prefix(shared) + "cover.jpg";
    images.set(key, new Uint8Array([1]));
    expect(
      (
        await user.query(api.books.list, {
          workspaceId: shared.workspaceId,
          paginationOpts,
        })
      ).page.map((b) => b._id),
    ).toEqual([shared.bookId]);
    expect((await shelf(user)).page.map((b) => b._id)).toEqual([mine]);
    await expect(
      user.action(api.assets.sign, { bookId: mine, keys: [sheet] }),
    ).rejects.toThrow();
    await expect(
      user.action(api.assets.reference, {
        bookId: mine,
        characterId: foreign.characters[0]._id,
        bytes: new Uint8Array([255, 216]).buffer,
      }),
    ).rejects.toThrow();
    const character = (await user.query(api.books.get, { bookId: mine }))
      ?.characters[0];
    if (!character) throw Error("Missing character");
    await user.action(api.assets.reference, {
      bookId: mine,
      characterId: character._id,
      bytes: new Uint8Array([255, 216]).buffer,
    });
    const secret = Buffer.from(crypto.randomUUID()).toString("base64");
    const now = new Date();
    const body = JSON.stringify({
      type: "user.deleted",
      data: { id: "user_1" },
    });
    const signature = new Webhook(secret).sign("msg_1", now, body);
    function webhook(value: string) {
      return t.fetch("/clerk", {
        method: "POST",
        headers: {
          "svix-id": "msg_1",
          "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
          "svix-signature": value,
        },
        body,
      });
    }
    vi.stubEnv("CLERK_WEBHOOK_SECRET", secret);
    try {
      expect((await webhook("invalid")).status).toBe(401);
      expect(await user.query(api.books.get, { bookId: mine })).toBeTruthy();
      expect((await webhook(signature)).status).toBe(204);
      expect((await webhook(signature)).status).toBe(204);
    } finally {
      vi.unstubAllEnvs();
    }
    await expect(user.mutation(api.workspaces.ensure, {})).rejects.toThrow(
      "Account unavailable",
    );
    await expect(
      user.action(api.assets.sign, { bookId: mine, keys: [] }),
    ).rejects.toThrow();
    await flush();
    expect(await t.run((ctx) => ctx.db.get("books", mine))).toBeNull();
    expect(
      await t.run((ctx) => ctx.db.get("workspaceAccounts", personal)),
    ).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("settings").first())).toBeNull();
    expect(
      (await t.run((ctx) => client.listTeams(ctx, "user_1", paginationOpts)))
        .page,
    ).toEqual([]);
    expect(
      await t.run((ctx) => ctx.db.get("books", shared.bookId)),
    ).toBeTruthy();
    expect(await other.query(api.books.get, { bookId: theirs })).toBeTruthy();
    expect(Array.from(images.keys()).sort()).toEqual(
      [sheet, copyKey(sheet, "small"), copyKey(sheet, "view"), key].sort(),
    );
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
    const scope = {
      workspaceId: await user.mutation(api.workspaces.ensure, {}),
      bookId,
    };
    await other.mutation(api.workspaces.ensure, {});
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
        layout: i === 0 ? ("wide-top" as const) : ("wide-bottom" as const),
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
    const flagged = drafts.pages[0]?.activeVersionId;
    if (!flagged) throw Error("Missing draft");
    await t.run((ctx) =>
      ctx.db.patch("pageVersions", flagged, {
        qaPassed: false,
        qaIssues: [
          "lettering: Panel 2 contains an unwanted signature",
          "identity: Remove duplicate eyes",
        ],
      }),
    );
    await user.mutation(api.books.approve, {
      bookId,
      stage: "finals",
      drafts: false,
    });
    const ready = await get();
    expect(ready.book).toMatchObject({
      workspaceId: scope.workspaceId,
      createdBy: "user_1",
      updatedBy: "user_1",
    });
    expect(ready.latest).toMatchObject({ ...scope, createdBy: "user_1" });
    expect(ready.latest?.pdfKey).toMatch(
      `workspaces/${scope.workspaceId}/books/${bookId}/exports/`,
    );
    const usage = await t.run((ctx) =>
      ctx.db
        .query("usageEvents")
        .withIndex("by_workspaceId_createdAt", (q) =>
          q.eq("workspaceId", scope.workspaceId),
        )
        .first(),
    );
    expect(usage).toMatchObject({ ...scope, actorId: "user_1" });
    await expect(
      other.query(api.books.history, {
        pageId: ready.pages[0]._id,
        paginationOpts,
      }),
    ).rejects.toThrow();
    expect(ready.book.status).toBe("ready");
    expect(ready.latest?.pageCount).toBe(3);
    expect(
      ready.latest?.pdfKey && images.get(ready.latest.pdfKey)?.length,
    ).toBeGreaterThan(100);
    const [first, second] = ready.pages;
    expect(first.version?.versionNumber).toBe(2);
    const [firstSaved, secondSaved] = await savedVersions(t, ready.pages);
    expect(firstSaved?.referenceKeys).toEqual([
      ready.characters[0].sheetImageKey,
    ]);
    expect(firstSaved?.promptUsed).toContain("Remove duplicate eyes");
    expect(firstSaved?.promptUsed).not.toContain("unwanted signature");
    expect(secondSaved?.referenceKeys).toEqual([
      ready.characters[0].sheetImageKey,
      drafts.pages[1].version?.imageKey,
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
    const [edited] = await savedVersions(t, changed.pages);
    expect(edited?.referenceKeys).toEqual([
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
  test.each([true, false])(
    "automatic finishing with repairs enabled = %s",
    async (autoRepair) => {
      const { user, flush } = setup();
      const bookId = await user.mutation(api.books.create, {
        ...brief,
        reviewStoryboard: false,
        finishing: { autoRepair, skipDrafts: true },
      });
      await flush();
      const report = (...value: string[]) => ({
        value,
        usage: estimate(models.text, 20, 20),
      });
      let covers = 0;
      const seen = new Set<string>();
      calls.inspect.mockImplementation(async (spec: { spec?: string }) => {
        if (!spec.spec)
          return ++covers === 1
            ? report("lettering: restore accent")
            : report();
        const v = JSON.parse(spec.spec).scenes[0].vignetteId;
        if (seen.has(v)) return report();
        seen.add(v);
        return report(
          v === "1a" ? "continuity: fix the key" : "identity: restore hair",
        );
      });
      await user.mutation(api.books.characters, {
        bookId,
        approve: true,
        descriptions: cast.map(({ slug, description }) => ({
          slug,
          description,
        })),
      });
      await flush();
      const data = await user.query(api.books.get, { bookId });
      if (!data) throw Error("Missing story");
      expect(data.book.status).toBe("ready");
      expect(data.book.narration).toBe(brief.userPrompt);
      expect(data.latest?.status).toBe("ready");
      expect(data.book.coverVersion).toBe(autoRepair ? 2 : 1);
      expect(calls.illustrate).toHaveBeenCalledTimes(autoRepair ? 6 : 4);
      expect(data.pages.every((p) => p.version?.tier === "final")).toBe(true);
      expect(data.pages[0].status).toBe("qa_flagged");
      expect(data.pages[1].versionCount).toBe(autoRepair ? 2 : 1);
      expect(data.pages[1].status).toBe(autoRepair ? "ready" : "qa_flagged");
      if (autoRepair) {
        expect(data.pages[1].version?.editInstruction).toContain(
          "restore hair",
        );
        expect(calls.inspect.mock.calls.at(-1)?.[1]).toHaveLength(3);
      }
    },
  );
  test("a failed quality improvement keeps the better original version", async () => {
    const { user, flush } = setup();
    const bookId = await user.mutation(api.books.create, {
      ...brief,
      reviewStoryboard: false,
      finishing: { autoRepair: true, skipDrafts: true },
    });
    await flush();
    calls.inspect.mockImplementation(async (spec: { spec?: string }) => ({
      value: spec.spec
        ? ["identity: wrong hair colour"]
        : ["lettering: incorrect title"],
      usage: estimate(models.text, 20, 20),
    }));
    await user.mutation(api.books.characters, {
      bookId,
      approve: true,
      descriptions: cast.map(({ slug, description }) => ({
        slug,
        description,
      })),
    });
    await flush();
    const data = await user.query(api.books.get, { bookId });
    expect(data?.book.status).toBe("ready");
    expect(data?.book.coverKey).toContain("/cover/v1.");
    expect(data?.book.coverIssues).toHaveLength(1);
    expect(data?.pages[0].versionCount).toBe(2);
    expect(data?.pages[0].version?.versionNumber).toBe(1);
    expect(data?.pages[0].status).toBe("qa_flagged");
    expect(data?.latest?.revision).toBe(data?.book.revision);
  });
  test("retry resumes after the saved character bible", async () => {
    const { user, flush } = setup();
    for (let i = 0; i < 4; i++)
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
    expect((await user.query(api.books.get, { bookId }))?.book.status).toBe(
      "generating_bible",
    );
    await flush();
    expect((await user.query(api.books.get, { bookId }))?.book.status).toBe(
      "awaiting_character_approval",
    );
    expect(calls.design).toHaveBeenCalledTimes(1);
  });
  describe("the picture line", () => {
    // Several books that need their character sheet at the same time.
    async function shelf(count: number) {
      const { t, user, flush } = setup();
      const ids: Id<"books">[] = [];
      for (let i = 0; i < count; i++)
        ids.push(await user.mutation(api.books.create, brief));
      const books = () =>
        Promise.all(ids.map((bookId) => user.query(api.books.get, { bookId })));
      const statuses = async () => (await books()).map((b) => b?.book.status);
      const line = () =>
        t.run(async (ctx) => ({
          pictures: await ctx.db.query("pictures").collect(),
          lines: await ctx.db.query("pictureLines").collect(),
        }));
      return { t, user, flush, ids, books, statuses, line };
    }
    const waiting = "awaiting_character_approval";
    test("all books share two places", async () => {
      const draw = calls.illustrate.getMockImplementation();
      let open = 0;
      let most = 0;
      calls.illustrate.mockImplementation(async (input) => {
        most = Math.max(most, ++open);
        await new Promise((resolve) => setTimeout(resolve, 20));
        open--;
        return draw?.(input);
      });
      const { flush, statuses, line } = await shelf(5);
      await flush();
      expect(await statuses()).toEqual(Array(5).fill(waiting));
      expect(calls.illustrate).toHaveBeenCalledTimes(5);
      expect(most).toBe(2);
      expect((await line()).pictures).toEqual([]);
    });
    test("a refusal pauses every book and no book fails", async () => {
      const { flush, books, statuses, line } = await shelf(3);
      const draw = calls.illustrate.getMockImplementation();
      const tries: number[] = [];
      const inLine: (boolean | undefined)[] = [];
      calls.illustrate.mockImplementation(async (input) => {
        tries.push(Date.now());
        if (tries.length > 1) inLine.push((await books())[0]?.inLine);
        if (tries.length <= 6) throw Error("busy");
        return draw?.(input);
      });
      await flush();
      expect(await statuses()).toEqual(Array(3).fill(waiting));
      // Six refusals, then one finished picture for each book.
      expect(calls.illustrate).toHaveBeenCalledTimes(9);
      const { lines, pictures } = await line();
      expect(pictures).toEqual([]);
      expect(lines).toMatchObject([
        { tier: "final", refusals: 0, pausedUntil: 0 },
      ]);
      const gaps = tries.map((time, i) => time - (tries[i - 1] ?? time));
      const pauses = gaps.filter((gap) => gap >= 9_000);
      expect(pauses.length).toBeGreaterThanOrEqual(5);
      expect(Math.max(...pauses)).toBeLessThan(62_000);
      expect(Math.max(...pauses)).toBeGreaterThanOrEqual(60_000);
      expect(inLine).toContain(true);
      expect((await books())[0]?.inLine).toBe(false);
    });
    test("an hour without a picture pauses the book and a retry continues it", async () => {
      const { user, flush, ids, books, statuses, line } = await shelf(1);
      const [bookId] = ids;
      if (!bookId) throw Error("Missing book");
      const draw = calls.illustrate.getMockImplementation();
      calls.illustrate.mockRejectedValue(Error("busy"));
      const started = Date.now();
      await flush();
      expect(Date.now() - started).toBeGreaterThan(60 * 60_000);
      expect(await statuses()).toEqual(["failed"]);
      expect((await books())[0]?.book.failedPictures).toEqual([
        { kind: "sheet" },
      ]);
      expect((await line()).pictures).toEqual([]);
      if (draw) calls.illustrate.mockImplementation(draw);
      await user.mutation(api.books.run, { bookId, action: { kind: "retry" } });
      await flush();
      expect(await statuses()).toEqual([waiting]);
      expect(calls.design).toHaveBeenCalledTimes(1);
    });
    test("a picture that exceeds its time limit is tried again and a late report is ignored", async () => {
      const { t, flush, statuses, line } = await shelf(1);
      const draw = calls.illustrate.getMockImplementation();
      calls.illustrate.mockImplementationOnce(async (input) => {
        const [picture] = (await line()).pictures;
        if (!picture?.startedAt) throw Error("Missing picture");
        await t.mutation(internal.pictures.settle, {
          pictureId: picture._id,
          tier: picture.tier,
          startedAt: picture.startedAt,
          outcome: { kind: "failed", error: "Too long" },
        });
        expect((await line()).pictures).toMatchObject([{ failures: 1 }]);
        return draw?.(input);
      });
      await flush();
      expect(await statuses()).toEqual([waiting]);
      // The late picture was saved, so it is not drawn twice.
      expect(calls.illustrate).toHaveBeenCalledTimes(1);
      expect((await line()).pictures).toEqual([]);
    });
  });
  test("a cover with empty sides is found and painted again from the start", async () => {
    const paint = async (bands: boolean) => {
      const scene = await sharp({
        create: {
          width: bands ? 220 : 400,
          height: 300,
          channels: 3,
          background: "#808080",
          noise: { type: "gaussian", mean: 128, sigma: 60 },
        },
      })
        .png()
        .toBuffer();
      const canvas = sharp({
        create: {
          width: 400,
          height: 300,
          channels: 3,
          background: "#ffffff",
        },
      }).composite([{ input: scene, gravity: "centre" }]);
      return new Uint8Array(await canvas.png().toBuffer());
    };
    const [good, bad] = await Promise.all([paint(false), paint(true)]);
    expect(await hasSideBands(good)).toBe(false);
    expect(await hasSideBands(bad)).toBe(true);
    let covers = 0;
    calls.illustrate.mockImplementation(async ({ prompt }) => ({
      value:
        prompt.includes("front of a picture book") && !covers++ ? bad : good,
      type: "png",
      width: 400,
      height: 300,
      usage: estimate(models.final, 0, 0, 1),
    }));
    const { get } = await finished(true);
    const { book } = await get();
    expect(book).toMatchObject({
      status: "ready",
      coverVersion: 2,
      coverIssues: [],
    });
    const second = calls.illustrate.mock.calls
      .map(([input]) => input)
      .filter((input) => input.prompt.includes("front of a picture book"))[1];
    expect(second?.prompt).toContain(sideBands);
    // Only the character sheet is a reference, not the bad cover.
    expect(second?.images).toHaveLength(1);
  });
  test("a caption moves away from a face, or the page is painted again", async () => {
    // Each page has one caption, checked at the top and at the bottom.
    calls.findFaces.mockResolvedValue({
      value: ["eyes", "face"],
      usage: estimate(models.text, 10, 10),
    });
    const moved = await (await finished(true)).get();
    expect(moved.pages.map((p) => p.version?.lowCaptions)).toEqual([[0], [0]]);
    expect(moved.pages.every((p) => p.version?.qaPassed)).toBe(true);
    expect(moved.pages.every((p) => p.versionCount === 1)).toBe(true);

    calls.findFaces.mockResolvedValue({
      value: ["eyes", "eyes"],
      usage: estimate(models.text, 10, 10),
    });
    const blocked = await (await finished(true)).get();
    expect(blocked.book.status).toBe("ready");
    expect(blocked.pages.map((p) => p.versionCount)).toEqual([2, 2]);
    expect(blocked.pages[0].version?.qaIssues).toEqual([coveredFace(0)]);

    calls.findFaces.mockRejectedValue(Error("503"));
    const unchecked = await (await finished(true)).get();
    expect(unchecked.book.status).toBe("ready");
    expect(unchecked.pages[0].version?.lowCaptions).toEqual([]);
  });
  async function finished(autoRepair = false) {
    const { t, user, flush } = setup();
    const bookId = await user.mutation(api.books.create, {
      ...brief,
      reviewStoryboard: false,
      finishing: { autoRepair, skipDrafts: true },
    });
    await flush();
    await user.mutation(api.books.characters, {
      bookId,
      approve: true,
      descriptions: cast.map(({ slug, description }) => ({
        slug,
        description,
      })),
    });
    await flush();
    const get = async () => {
      const story = await user.query(api.books.get, { bookId });
      const [first] = story?.pages ?? [];
      if (!story || !first) throw Error("Missing story");
      return { ...story, first };
    };
    return { t, user, flush, bookId, get };
  }
  test("the studio gets smaller copies of each picture and no image prompts", async () => {
    const original = calls.illustrate.getMockImplementation();
    const value = new Uint8Array(
      await sharp({
        create: { width: 2000, height: 2000, channels: 3, background: "red" },
      })
        .jpeg()
        .toBuffer(),
    );
    calls.illustrate.mockImplementation(async (input) => ({
      ...(await original?.(input)),
      type: "jpg",
      value,
    }));
    const { t, user, flush, get } = await finished();
    const { book, characters, first } = await get();
    expect(first.version).not.toHaveProperty("promptUsed");
    const history = await user.query(api.books.history, {
      pageId: first._id,
      paginationOpts,
    });
    expect(history.page[0]).not.toHaveProperty("promptUsed");
    const keys = [
      book.coverKey,
      characters[0]?.sheetImageKey,
      first.version?.imageKey,
    ].map((key) => {
      if (!key) throw Error("Missing picture");
      return key;
    });
    async function check() {
      for (const key of keys)
        for (const size of ["small", "view"] as const)
          expect(
            await sharp(images.get(copyKey(key, size))).metadata(),
          ).toMatchObject({ format: "jpeg", width: sizes[size] });
    }
    await check();
    for (const key of images.keys())
      if (/\.(small|view)\.jpg$/.test(key)) images.delete(key);
    await t.action(internal.render.addMissingCopies, {});
    await flush();
    await check();
  });
  test("the author's title and page notes reach the writer and designer", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    calls.narrate.mockResolvedValue({
      value: "¡Hola!",
      usage: estimate(models.text, 10, 20),
    });
    const { owner, flush } = group();
    const { reviewStoryboard: _review, ...draft } = brief;
    const bookId = await owner.mutation(api.books.create, brief);
    await owner.mutation(api.books.saveDraft, {
      ...draft,
      bookId,
      keepNarration: false,
      revision: 0,
      title: "El farol azul",
      pagePlan: [
        { caption: "", scene: "" },
        { caption: "¡Chis!", scene: "Llueve" },
      ],
    });
    await owner.mutation(api.billing.preview, { bookId });
    await flush();
    for (const call of [calls.narrate, calls.design]) {
      const notes = call.mock.lastCall?.[2];
      expect(notes).toContain("El farol azul");
      expect(notes).toContain(
        '{"page":2,"openingCaption":"¡Chis!","illustration":"Llueve"}',
      );
    }
    expect(calls.storyboard.mock.lastCall?.[4]).toEqual([
      { caption: "", scene: "" },
      { caption: "¡Chis!", scene: "Llueve" },
    ]);
  });
  test("a manuscript that cannot fit stays a draft until the author changes it", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_local");
    const { owner } = group();
    const long = { ...brief, userPrompt: "palabra ".repeat(200) };
    const bookId = await owner.mutation(api.books.create, long);
    const start = () => owner.mutation(api.billing.preview, { bookId });
    await expect(start()).rejects.toThrow("fit in this book");
    await expect(
      owner.mutation(internal.billing.reserve, { bookId, plan: "pro" }),
    ).rejects.toThrow("fit in this book");
    const { reviewStoryboard: _review, ...draft } = long;
    await owner.mutation(api.books.saveDraft, {
      ...draft,
      bookId,
      revision: 0,
      title: "",
      targetPageCount: 3,
      pagePlan: Array.from({ length: 3 }, () => ({ caption: "", scene: "" })),
    });
    await start();
    vi.stubEnv("STRIPE_SECRET_KEY", undefined);
    await expect(owner.mutation(api.books.create, long)).rejects.toThrow(
      "fit in this book",
    );
  });
  test("a changed character keeps the previous sheet and an unchanged redraw starts fresh", async () => {
    const { t, user, flush } = setup();
    const bookId = await user.mutation(api.books.create, brief);
    await flush();
    const get = () => user.query(api.books.get, { bookId });
    async function redraw(description: string) {
      const sheet = (await get())?.characters[0]?.sheetImageKey;
      if (!sheet) throw Error("Missing sheet");
      // Give each saved sheet its own content to recognize it as a reference.
      const saved = new TextEncoder().encode(sheet);
      images.set(sheet, saved);
      await user.mutation(api.books.characters, {
        bookId,
        approve: false,
        descriptions: [{ slug: "roque", description }],
      });
      await flush();
      const input = calls.illustrate.mock.lastCall?.[0];
      return { input, saved };
    }
    for (const description of ["Red hair", "Green hat"]) {
      const { input, saved } = await redraw(description);
      expect(input.images).toEqual([saved]);
      expect(input.prompt).toContain("previous sheet");
      expect(input.prompt).toContain(description);
    }
    const { input } = await redraw("Green hat");
    expect(input.images).toEqual([]);
    expect(input.prompt).not.toContain("previous sheet");

    const story = await get();
    const character = story?.characters[0];
    if (!character) throw Error("Missing character");
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, { edition: "storybook", redraws: 0 }),
    );
    const stored = images.size;
    await expect(
      user.action(api.assets.reference, {
        bookId,
        characterId: character._id,
        bytes: new Uint8Array([255, 216]).buffer,
      }),
    ).rejects.toThrow("need a redraw");
    expect(images.size).toBe(stored);
    expect((await get())?.characters[0]?.sheetImageKey).toBeTruthy();
  });
  async function buyPack(
    t: ReturnType<typeof setup>["t"],
    buyer: ReturnType<typeof setup>["user"],
  ) {
    const order = await buyer.mutation(internal.billing.reserve, {
      plan: "redraws_5",
    });
    const ids = { orderId: order._id, sessionId: "cs_pack" };
    await t.mutation(internal.billing.bind, ids);
    await t.mutation(internal.billing.settle, {
      ...ids,
      orgId: order.workspaceId,
      plan: "redraws_5",
      cents: 99,
      currency: "eur",
      paid: true,
    });
    return async () => (await buyer.query(api.billing.options, {})).packBalance;
  }
  test("uses included redraws before packs, completes on save and releases on terminal failure", async () => {
    const { t, user, bookId, get, flush } = await finished();
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, { edition: "plus", redraws: 1 }),
    );
    const balance = await buyPack(t, user);
    const redraw = () =>
      user.mutation(api.books.run, { bookId, action: { kind: "cover" } });
    await redraw();
    expect(await balance()).toBe(5);
    await flush();
    expect((await get()).book.redraws).toBe(0);
    await redraw();
    expect(await balance()).toBe(4);
    await flush();
    expect(await balance()).toBe(4);
    expect((await get()).book.packChargeId).toBeUndefined();
    calls.illustrate.mockRejectedValue(Error("SAFETY"));
    await redraw();
    expect(await balance()).toBe(3);
    await flush();
    expect(await balance()).toBe(4);
  });
  test("one remaining redraw can only be reserved on one of two books", async () => {
    const { t, user, bookId, get, flush } = await finished();
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, { edition: "plus", redraws: 0 }),
    );
    const balance = await buyPack(t, user);
    const redraw = (id: Id<"books">) =>
      user.mutation(api.books.run, { bookId: id, action: { kind: "cover" } });
    for (let i = 0; i < 4; i++) {
      await redraw(bookId);
      await flush();
    }
    expect(await balance()).toBe(1);
    const { _id, _creationTime, ...copy } = (await get()).book;
    const second = await t.run((ctx) => ctx.db.insert("books", copy));
    const results = await Promise.allSettled([redraw(bookId), redraw(second)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await balance()).toBe(0);
    await flush();
  });
  test("another member cannot spend a pack and a free sample cannot use it", async () => {
    const { owner, t, member } = checkout();
    await owner.mutation(api.workspaces.ensure, {});
    const { workspaceId } = await owner.mutation(api.workspaces.create, {
      name: "Shared",
    });
    const { token } = await owner.action(api.invitations.invite, {
      workspaceId,
      request: { email: "sam@example.com", role: "member" },
      sendEmail: false,
    });
    await member.mutation(api.invitations.accept, { token });
    const bookId = await owner.mutation(api.books.create, {
      ...brief,
      workspaceId,
    });
    const balance = await buyPack(t, owner);
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, {
        edition: "plus",
        status: "ready",
        redraws: 0,
      }),
    );
    const action = { kind: "cover" } as const;
    await expect(
      member.mutation(api.books.run, { bookId, action }),
    ).rejects.toThrow("No redraws");
    expect((await member.query(api.billing.options, {})).packBalance).toBe(0);
    await t.run((ctx) => ctx.db.patch("books", bookId, { edition: "preview" }));
    await expect(
      owner.mutation(api.books.run, { bookId, action }),
    ).rejects.toThrow("unavailable");
    expect(await balance()).toBe(5);
  });
  test("a retryable sheet failure holds the pack redraw until deletion", async () => {
    const { t, user, flush } = setup();
    const bookId = await user.mutation(api.books.create, brief);
    await flush();
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, { edition: "plus", redraws: 0 }),
    );
    const balance = await buyPack(t, user);
    calls.illustrate.mockRejectedValue(Error("SAFETY"));
    await user.mutation(api.books.characters, {
      bookId,
      approve: false,
      descriptions: cast.map(({ slug, description }) => ({
        slug,
        description,
      })),
    });
    await flush();
    expect((await user.query(api.books.get, { bookId }))?.book).toMatchObject({
      status: "failed",
      pendingRedraw: true,
    });
    expect(await balance()).toBe(4);
    await user.mutation(api.assets.remove, { bookId });
    expect(await balance()).toBe(5);
    await flush();
  });
  test("deleting the buyer blocks access and flags a late pack payment", async () => {
    const { owner, t } = checkout();
    const balance = await buyPack(t, owner);
    expect(await balance()).toBe(5);
    const order = await owner.mutation(internal.billing.reserve, {
      plan: "redraws_15",
    });
    const ids = { orderId: order._id, sessionId: "cs_late_pack" };
    await t.mutation(internal.billing.bind, ids);
    await t.mutation(internal.workspaces.deleteAccount, { userId: "user_ana" });
    await expect(balance()).rejects.toThrow("unavailable");
    await t.mutation(internal.billing.settle, {
      ...ids,
      orgId: order.workspaceId,
      plan: order.plan,
      cents: order.cents,
      currency: "eur",
      paid: true,
    });
    expect(
      (await t.run((ctx) => ctx.db.get("orders", order._id)))?.status,
    ).toBe("refund_due");
  });
  test("a rejected edit keeps the finished book usable and returns the redraw", async () => {
    const { t, user, flush, bookId, get } = await finished();
    const before = await get();
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, { edition: "storybook", redraws: 1 }),
    );
    calls.illustrate.mockRejectedValue(Error("SAFETY"));
    await user.mutation(api.books.run, {
      bookId,
      action: {
        kind: "edit",
        pageId: before.first._id,
        instruction: "Add a hat",
      },
    });
    await flush();
    const after = await get();
    expect(after.book).toMatchObject({ status: "ready", redraws: 1 });
    expect(after.book.pendingRedraw).toBeUndefined();
    expect(after.book.activeWorkflowId).toBeUndefined();
    expect(after.book.errorMessage).toContain("No redraw was used");
    expect(after.first).toMatchObject({
      status: "ready",
      activeVersionId: before.first.activeVersionId,
    });
    await user.mutation(api.books.run, {
      bookId,
      action: { kind: "export", format: "print" },
    });
    await flush();
    const exported = await get();
    expect(exported.latest).toMatchObject({ status: "ready", format: "print" });
    expect(exported.book.errorMessage).toBeUndefined();
  });
  test("a refused character sheet can be redrawn with other details and without the photo", async () => {
    const { t, user, flush } = setup();
    const bookId = await user.mutation(api.books.create, brief);
    await flush();
    const get = async () => {
      const story = await user.query(api.books.get, { bookId });
      const [character] = story?.characters ?? [];
      if (!story || !character) throw Error("Missing story");
      return { ...story, character };
    };
    const upload = async () =>
      user.action(api.assets.reference, {
        bookId,
        characterId: (await get()).character._id,
        bytes: new Uint8Array([255, 216]).buffer,
      });
    await t.run((ctx) =>
      ctx.db.patch("books", bookId, { edition: "storybook", redraws: 1 }),
    );
    await upload();
    calls.illustrate.mockClear();
    for (let i = 0; i < 4; i++)
      calls.illustrate.mockRejectedValueOnce(Error("SAFETY"));
    await user.mutation(api.books.characters, {
      bookId,
      approve: false,
      descriptions: [{ slug: "roque", description: "blond toddler" }],
    });
    await flush();
    const failed = await get();
    expect(failed.book).toMatchObject({
      status: "failed",
      failedPictures: [{ kind: "sheet" }],
      redraws: 1,
    });
    expect(failed.book.errorMessage).toContain("change the details below");
    expect(calls.illustrate.mock.lastCall?.[0].images).toHaveLength(1);
    // The author can also replace the photo while the book is paused.
    await upload();
    expect((await get()).character.referencePhotoKey).not.toBe(
      failed.character.referencePhotoKey,
    );
    const retry = (description: string) =>
      user.mutation(api.books.run, {
        bookId,
        action: {
          kind: "retry",
          changes: [
            {
              kind: "sheet",
              characters: [
                { slug: "roque", description, artNote: "", removePhoto: true },
              ],
            },
          ],
        },
      });
    await expect(retry(" ")).rejects.toThrow("Describe each character");
    expect((await get()).book.status).toBe("failed");
    await retry("A boy in a green coat");
    await expect(retry("Too late")).rejects.toThrow("This book changed");
    await expect(upload()).rejects.toThrow("during character review");
    await flush();
    const { book, character } = await get();
    expect(book.status).toBe("awaiting_character_approval");
    // The author asked for one redraw. The failed attempts are free.
    expect(book.redraws).toBe(0);
    expect(book.failedPictures).toBeUndefined();
    expect(book.sheetNeedsUpdate).toBeUndefined();
    expect(character.referencePhotoKey).toBeUndefined();
    expect(character.sheetImageKey).toBeTruthy();
    const input = calls.illustrate.mock.lastCall?.[0];
    expect(input.images).toHaveLength(0);
    expect(input.prompt).toContain("green coat");
  });
  test("a refused cover or page can be changed without drawing the other pictures again", async () => {
    const draw = calls.illustrate.getMockImplementation();
    const refused = new Set(["dragon", "sword"]);
    calls.design.mockImplementation(async () => ({
      value: {
        styleSheet: {
          artStyle: "ink",
          mood: "warm",
          palette: ["gold"],
          hexPalette: ["#ffffff"],
          world: "shop",
          renderingNotes: "flat",
        },
        coverSpec: { title: "Roque", subtitle: "", imageryPrompt: "A dragon" },
        characters: cast,
      },
      usage: estimate(models.text, 20, 40),
    }));
    calls.storyboard.mockImplementation(async () => ({
      value: pages.map((p, i) => ({
        ...p,
        vignettes: p.vignettes.map((v) => ({
          ...v,
          imageryPrompt: i ? "Roque lifts a sword" : v.imageryPrompt,
        })),
      })),
      usage: estimate(models.text, 10, 20),
    }));
    calls.illustrate.mockImplementation(async (input: { prompt: string }) => {
      for (const word of refused)
        if (input.prompt.includes(word)) throw Error("SAFETY");
      return draw?.(input);
    });
    const { t, user, flush, bookId, get } = await finished();
    const cover = await get();
    expect(cover.book).toMatchObject({
      status: "failed",
      failedPictures: [{ kind: "cover" }],
    });
    type Action = FunctionArgs<typeof api.books.run>["action"];
    const run = (
      change: NonNullable<
        Extract<Action, { kind: "retry" }>["changes"]
      >[number],
    ) =>
      user.mutation(api.books.run, {
        bookId,
        action: { kind: "retry", changes: [change] },
      });
    await expect(
      run({
        kind: "page",
        pageId: cover.first._id,
        imageryPrompts: ["A garden"],
      }),
    ).rejects.toThrow("This book changed");
    await expect(
      run({ kind: "cover", title: " ", imageryPrompt: "A key" }),
    ).rejects.toThrow("Add a title");
    await run({ kind: "cover", title: "La llave", imageryPrompt: "A key" });
    await flush();

    const page = await get();
    const second = page.pages[1];
    if (!second) throw Error("Missing page");
    expect(page.book).toMatchObject({
      status: "failed",
      title: "La llave",
      failedPictures: [{ kind: "page", pageId: second._id }],
    });
    expect(page.book.coverKey).toBeTruthy();
    expect(page.first.version?.tier).toBe("final");
    const change = (pageId: Id<"pages">, imageryPrompts: string[]) =>
      run({ kind: "page", pageId, imageryPrompts });
    await expect(change(page.first._id, ["A garden"])).rejects.toThrow(
      "This book changed",
    );
    await expect(change(second._id, [""])).rejects.toThrow(
      "Add illustration notes",
    );
    calls.illustrate.mockClear();
    await change(second._id, ["Roque lifts a flower"]);
    await flush();
    const done = await get();
    expect(done.book.status).toBe("ready");
    expect(done.book.failedPictures).toBeUndefined();
    expect(done.pages[1]?.vignettes[0]).toMatchObject({
      bubbleText: "¡Hola!",
      imageryPrompt: "Roque lifts a flower",
    });
    // Only the refused page is drawn again.
    expect(calls.illustrate).toHaveBeenCalledTimes(1);
    expect(done.first.activeVersionId).toBe(page.first.activeVersionId);
    const [version] = await savedVersions(t, done.pages.slice(1));
    expect(version?.promptUsed).toContain("flower");
  });
  test("refused pages are reported together and do not copy their old drafts", async () => {
    const { user, flush } = setup();
    const bookId = await user.mutation(api.books.create, {
      ...brief,
      reviewStoryboard: false,
    });
    await flush();
    await user.mutation(api.books.characters, {
      bookId,
      approve: true,
      descriptions: [{ slug: "roque", description: "blond toddler" }],
    });
    await flush();
    const get = () => user.query(api.books.get, { bookId });
    expect((await get())?.book.status).toBe("reviewing_drafts");
    const draw = calls.illustrate.getMockImplementation();
    calls.illustrate.mockImplementation(async (input) => {
      if (input.tier === "final" && input.prompt.includes("holds a key"))
        throw Error("SAFETY");
      return draw?.(input);
    });
    await user.mutation(api.books.approve, {
      bookId,
      stage: "finals",
      drafts: true,
    });
    await flush();
    // Both refused pages are reported together, and the cover is already done.
    const paused = await get();
    expect(paused?.book.coverKey).toBeTruthy();
    expect(paused?.book.failedPictures).toEqual(
      paused?.pages.map((p) => ({ kind: "page", pageId: p._id })),
    );
    calls.illustrate.mockClear();
    await user.mutation(api.books.run, {
      bookId,
      action: {
        kind: "retry",
        changes: paused?.pages.map((p) => ({
          kind: "page",
          pageId: p._id,
          imageryPrompts: ["Roque waves"],
        })),
      },
    });
    await flush();
    expect(calls.illustrate).toHaveBeenCalledTimes(2);
    // Only the character sheet is a reference.
    for (const [input] of calls.illustrate.mock.calls)
      expect(input.images).toHaveLength(1);
    expect((await get())?.book.status).toBe("ready");
  });
  test("a checker outage keeps new artwork and marks it as unchecked", async () => {
    const { user, flush, bookId, get } = await finished();
    const { first } = await get();
    calls.inspect.mockRejectedValue(Error("503"));
    for (const action of [
      { kind: "regenerate", pageId: first._id, tier: "final" },
      { kind: "cover" },
    ] as const) {
      await user.mutation(api.books.run, { bookId, action });
      await flush();
    }
    const after = await get();
    expect(after.book.status).toBe("ready");
    expect(after.book.coverKey).toContain("/cover/v2.");
    expect(after.book.coverIssues).toBeUndefined();
    expect(after.first).toMatchObject({ status: "ready", versionCount: 2 });
    expect(after.first.version).toMatchObject({
      versionNumber: 2,
      qaSkipped: true,
    });
    expect(after.first.version?.qaPassed).toBeUndefined();
  });
  test("an automatic correction that cannot be checked restores the original", async () => {
    calls.inspect.mockImplementation(async (spec: { spec?: string }) => {
      if (calls.illustrate.mock.calls.length > 4) throw Error("503");
      return {
        value: spec.spec ? ["identity: wrong hair"] : ["lettering: wrong"],
        usage: estimate(models.text, 20, 20),
      };
    });
    const { get } = await finished(true);
    const { book, first } = await get();
    expect(book.status).toBe("ready");
    expect(book.coverKey).toContain("/cover/v1.");
    expect(book.coverIssues).toHaveLength(1);
    expect(first).toMatchObject({ versionCount: 2, status: "qa_flagged" });
    expect(first.version?.versionNumber).toBe(1);
  });
  test("a book with all its artwork stays editable when its PDF fails", async () => {
    const original = calls.illustrate.getMockImplementation();
    // An unreadable image reaches the PDF step because the checker is mocked.
    calls.illustrate.mockImplementation(async (input) => ({
      ...(await original?.(input)),
      value: new Uint8Array([1, 2, 3]),
    }));
    const { get } = await finished();
    const { book, latest } = await get();
    expect(book.status).toBe("ready");
    expect(book.errorMessage).toContain("PDF");
    expect(latest?.status).toBe("failed");
  });
  test("digital PDFs use view copies and print PDFs compress full-resolution art", async () => {
    const original = calls.illustrate.getMockImplementation();
    // Create a textured high-bitrate 2048x2048 JPEG so compression savings are realistic.
    const pixels = Buffer.alloc(2048 * 2048 * 3);
    for (let i = 0; i < pixels.length; i += 3) {
      const p = i / 3;
      pixels[i] = (p * 37) & 255;
      pixels[i + 1] = ((p >> 4) * 53) & 255;
      pixels[i + 2] = ((p >> 8) * 97) & 255;
    }
    const rawArt = new Uint8Array(
      await sharp(pixels, { raw: { width: 2048, height: 2048, channels: 3 } })
        .jpeg({ quality: 100 })
        .toBuffer(),
    );
    calls.illustrate.mockImplementation(async (input) => ({
      ...(await original?.(input)),
      type: "jpg",
      value: rawArt,
    }));
    const { user, bookId, flush, get } = await finished();
    const initial = await get();
    const digitalSize = initial.latest?.fileSizeBytes ?? 0;
    expect(initial.latest).toMatchObject({
      format: "digital",
      status: "ready",
    });
    // Cover + 2 pages = 3 images. Digital PDF using 1600px view copies should be far smaller than 3 raw originals.
    expect(digitalSize).toBeGreaterThan(0);
    expect(digitalSize).toBeLessThan(rawArt.length * 1.5);

    // Deleting view copies forces the digital fallback compressor and still stays compact.
    for (const key of images.keys())
      if (key.endsWith(".view.jpg")) images.delete(key);
    await user.mutation(api.books.run, {
      bookId,
      action: { kind: "export", format: "digital" },
    });
    await flush();
    const fallback = await get();
    expect(fallback.latest).toMatchObject({
      format: "digital",
      status: "ready",
    });
    expect(fallback.latest?.fileSizeBytes ?? 0).toBeLessThan(
      rawArt.length * 1.5,
    );

    // Print PDF keeps full 2048x2048 resolution but re-encodes with mozjpeg quality 90.
    await user.mutation(api.books.run, {
      bookId,
      action: { kind: "export", format: "print" },
    });
    await flush();
    const print = await get();
    const printSize = print.latest?.fileSizeBytes ?? 0;
    expect(print.latest).toMatchObject({ format: "print", status: "ready" });
    expect(printSize).toBeGreaterThan(digitalSize);
    expect(printSize).toBeLessThan(rawArt.length * 2.2);
    // Full-size artwork takes several seconds on a small CI machine.
  }, 30_000);
  test("incomplete panels explain what to fix", async () => {
    const { user, bookId, get } = await finished();
    const { book, pages: saved } = await get();
    await expect(
      user.mutation(api.books.savePages, {
        bookId,
        revision: book.revision,
        pages: saved.map((p) => ({
          id: p._id,
          pageNumber: p.pageNumber,
          layout: p.layout,
          vignettes: p.vignettes.map((v) => ({ ...v, imageryPrompt: " " })),
        })),
      }),
    ).rejects.toThrow("Add illustration notes to every panel");
  });
  test("translates a finished paid book once, reuses interior art, repaints the cover and emails the buyer", async () => {
    const mailMock = vi.fn().mockImplementation(async () =>
      Response.json({
        success: true,
        data: { emails: [{ email: "queued-id" }] },
      }),
    );
    vi.stubGlobal("fetch", mailMock);
    vi.stubEnv("PLUNK_TEST_MODE", "false");
    vi.stubEnv("PLUNK_API_KEY", "test");
    vi.stubEnv("PLUNK_FROM_EMAIL", "books@example.com");
    vi.stubEnv("APP_ORIGIN", "https://example.com");
    try {
      const { owner, t, bookId, flush, get } = await paidBook("pro");
      await flush();
      await owner.mutation(api.books.characters, {
        bookId,
        approve: true,
        descriptions: cast.map(({ description, slug }) => ({
          description,
          slug,
        })),
      });
      await flush();
      await owner.mutation(api.books.approve, {
        bookId,
        stage: "storyboard",
        drafts: false,
      });
      await flush();
      const source = await get();
      if (!source?.book.coverKey) throw Error("Missing finished source book");
      // Mark a low caption on page 1 so we verify it carries over to the translation.
      const firstVersion = source.pages[0]?.version?._id;
      if (!firstVersion) throw Error("Missing first page version");
      await t.run((ctx) =>
        ctx.db.patch("pageVersions", firstVersion, { lowCaptions: [0] }),
      );
      expect(mailMock).toHaveBeenCalledTimes(1);
      mailMock.mockClear();
      calls.illustrate.mockClear();
      calls.translateBook.mockClear();

      // Reject invalid translation targets before opening Stripe checkout.
      await expect(
        owner.action(api.checkout.open, { bookId, plan: "language" }),
      ).rejects.toThrow("supported language");
      await expect(
        owner.action(api.checkout.open, {
          bookId,
          plan: "language",
          targetLanguage: "es",
        }),
      ).rejects.toThrow("different language");
      await expect(
        owner.action(api.checkout.open, {
          bookId,
          plan: "language",
          targetLanguage: "jp",
        }),
      ).rejects.toThrow("supported language");

      stripeApi.create.mockImplementationOnce(async (input) => ({
        id: "cs_lang_en",
        livemode: false,
        metadata: input.metadata,
        amount_subtotal: offers.language.cents,
        amount_total: offers.language.cents,
        currency: "eur",
        status: "open",
        url: "https://checkout.stripe.com/lang-en",
      }));
      const url = await owner.action(api.checkout.open, {
        bookId,
        plan: "language",
        targetLanguage: "en",
        locale: "es",
      });
      expect(url).toBe("https://checkout.stripe.com/lang-en");
      const openState = await get();
      expect(openState?.pendingPlan).toBe("language");
      expect(openState?.pendingTargetLanguage).toBe("en");
      // Editing, exporting, or requesting another language stays locked during checkout.
      await expect(
        owner.mutation(api.books.run, {
          bookId,
          action: { kind: "export", format: "digital" },
        }),
      ).rejects.toThrow("checkout");
      await expect(
        owner.action(api.checkout.open, {
          bookId,
          plan: "language",
          targetLanguage: "fr",
        }),
      ).rejects.toThrow("checkout");

      const metadata = stripeApi.create.mock.lastCall?.[0].metadata;
      expect(stripeApi.create.mock.lastCall?.[0]).toMatchObject({
        locale: "es",
        automatic_tax: { enabled: true },
        consent_collection: { terms_of_service: "required" },
        custom_text: {
          terms_of_service_acceptance: {
            message: expect.stringContaining("https://embota.com/es/terminos"),
          },
        },
      });
      expect(metadata).toMatchObject({
        plan: "language",
        bookId,
        targetLanguage: "en",
      });
      const successUrl = stripeApi.create.mock.lastCall?.[0].success_url;
      expect(successUrl).toContain(
        "?checkout=success&order=" + metadata.orderId,
      );

      // Flag the first translated cover once to verify automatic cover repair runs.
      calls.inspect.mockResolvedValueOnce({
        value: ["lettering: Title typo Fix spelling"],
        usage: estimate(models.text, 20, 20),
      });
      const payload = JSON.stringify({
        id: "evt_lang_en",
        type: "checkout.session.completed",
        livemode: false,
        object: "event",
        created: Math.floor(Date.now() / 1000),
        data: {
          object: {
            id: "cs_lang_en",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            client_reference_id: metadata.orderId,
            amount_subtotal: offers.language.cents,
            amount_total: offers.language.cents,
            currency: "eur",
            livemode: false,
            metadata,
          },
        },
      });
      const signature = new Stripe(
        "sk_test_offline",
      ).webhooks.generateTestHeaderString({ payload, secret: "whsec_offline" });
      // Deliver twice to verify idempotency.
      for (let i = 0; i < 2; i++)
        expect(
          (
            await t.fetch("/stripe/webhook", {
              method: "POST",
              headers: { "stripe-signature": signature },
              body: payload,
            })
          ).status,
        ).toBe(200);
      await flush();

      const updatedSource = await get();
      expect(updatedSource?.pendingPlan).toBeUndefined();
      expect(updatedSource?.translations).toHaveLength(1);
      expect(updatedSource?.translatedOrders).toEqual([
        {
          orderId: metadata.orderId,
          bookId: updatedSource?.translations[0]?._id,
        },
      ]);
      const translatedId = updatedSource?.translations[0]?._id;
      if (!translatedId) throw Error("Missing translated book");
      const translated = await owner.query(api.books.get, {
        bookId: translatedId,
      });
      if (!translated) throw Error("Cannot load translated book");
      expect(translated.book).toMatchObject({
        status: "ready",
        language: "en",
        edition: "pro",
        redraws: 0,
        title: "Roque (en)",
        sourceBookId: bookId,
      });
      expect(translated.sourceBook).toEqual({
        _id: bookId,
        title: "Roque",
        language: "es",
      });
      expect(translated.pages.map((p) => p.vignettes[0]?.bubbleText)).toEqual([
        "¡Hola! (en)",
        "¡Hola! (en)",
      ]);
      expect(translated.pages[0]?.version?.lowCaptions).toEqual([0]);
      // Only cover + 1 repair cover were painted; interior pages were reused without regenerating.
      expect(calls.translateBook).toHaveBeenCalledTimes(1);
      expect(calls.illustrate).toHaveBeenCalledTimes(2);
      expect(calls.illustrate.mock.calls[0]?.[0].prompt).toContain(
        "Repaint the first cover with the new translated title",
      );
      expect(calls.illustrate.mock.calls[0]?.[0].images).toHaveLength(2);
      // Ready email sent once with link to the translated book.
      expect(mailMock).toHaveBeenCalledTimes(1);
      const emailBody = JSON.parse(mailMock.mock.calls[0]?.[1].body);
      expect(emailBody.body).toContain(
        "https://example.com/app/books/" + translatedId,
      );
      // Print-shop PDF works on a translated Pro book, and edits stay independent of the original.
      await owner.mutation(api.books.savePages, {
        bookId: translatedId,
        revision: translated.book.revision,
        pages: translated.pages.map(
          ({ _id, pageNumber, layout, vignettes }) => ({
            id: _id,
            pageNumber,
            layout,
            vignettes: vignettes.map((v) => ({ ...v, bubbleText: "Edited!" })),
          }),
        ),
      });
      await owner.mutation(api.books.run, {
        bookId: translatedId,
        action: { kind: "export", format: "print" },
      });
      await flush();
      expect(
        (await owner.query(api.books.get, { bookId: translatedId }))?.latest,
      ).toMatchObject({ format: "print", status: "ready" });
      expect((await get())?.pages[0]?.vignettes[0]?.bubbleText).toBe("¡Hola!");
      // Moving the translated book to a shared library succeeds cleanly.
      const shared = await owner.mutation(api.workspaces.create, {
        name: "Family",
      });
      await owner.action(api.moves.move, {
        bookId: translatedId,
        workspaceId: shared.workspaceId,
      });
      // Deleting the source book leaves the translated book intact.
      await owner.mutation(api.assets.remove, { bookId });
      await flush();
      const stillThere = await owner.query(api.books.get, {
        bookId: translatedId,
      });
      expect(stillThere?.book.status).toBe("ready");
      expect(stillThere?.sourceBook).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  test("rejects language checkout on unpaid, non-ready and science books, and cancels cleanly", async () => {
    const { owner, t, flush } = checkout();
    const draftId = await owner.mutation(api.books.create, brief);
    await expect(
      owner.action(api.checkout.open, {
        bookId: draftId,
        plan: "language",
        targetLanguage: "en",
      }),
    ).rejects.toThrow("unavailable");
    await expect(
      owner.action(api.checkout.open, {
        bookId: draftId,
        plan: "plus",
        targetLanguage: "en",
      }),
    ).rejects.toThrow("Invalid purchase");

    // A Plus book translates cleanly, inherits non-print tier, and supports cancel.
    const plus = await paidBook("plus");
    await plus.flush();
    await plus.owner.mutation(api.books.characters, {
      bookId: plus.bookId,
      approve: true,
      descriptions: cast.map(({ description, slug }) => ({
        description,
        slug,
      })),
    });
    await plus.flush();
    await plus.owner.mutation(api.books.approve, {
      bookId: plus.bookId,
      stage: "storyboard",
      drafts: false,
    });
    await plus.flush();

    stripeApi.create.mockImplementationOnce(async (input) => ({
      id: "cs_lang_cancel",
      livemode: false,
      metadata: input.metadata,
      amount_subtotal: offers.language.cents,
      amount_total: offers.language.cents,
      currency: "eur",
      status: "open",
      url: "https://checkout.stripe.com/lang-cancel",
    }));
    stripeApi.retrieve.mockImplementationOnce(async () => ({
      id: "cs_lang_cancel",
      livemode: false,
      metadata: stripeApi.create.mock.lastCall?.[0].metadata,
      amount_subtotal: offers.language.cents,
      amount_total: offers.language.cents,
      currency: "eur",
      status: "open",
      url: "https://checkout.stripe.com/lang-cancel",
    }));
    await plus.owner.action(api.checkout.open, {
      bookId: plus.bookId,
      plan: "language",
      targetLanguage: "fr",
    });
    await plus.owner.action(api.checkout.open, {
      bookId: plus.bookId,
      plan: "language",
      targetLanguage: "fr",
      cancel: true,
    });
    expect(stripeApi.expire).toHaveBeenCalledWith("cs_lang_cancel");
    expect((await plus.get())?.pendingPlan).toBeUndefined();
    expect((await plus.get())?.translations).toEqual([]);

    // Non-stories (science) book rejects language checkout.
    const workspaceId = await owner.mutation(api.workspaces.ensure, {});
    const scienceId = await t.run((ctx) =>
      ctx.db.insert("books", {
        ...brief,
        world: "science",
        workspaceId,
        createdBy: "user_ana",
        updatedBy: "user_ana",
        title: "Stars",
        status: "ready",
        edition: "pro",
        totalCostMicros: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        revision: 0,
        sheetVersion: 0,
      }),
    );
    await expect(
      owner.action(api.checkout.open, {
        bookId: scienceId,
        plan: "language",
        targetLanguage: "en",
      }),
    ).rejects.toThrow("can’t be changed here");
    await flush();
  });
});
