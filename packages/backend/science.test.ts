/// <reference types="vite/client" />

import credits from "@clipin/convex-credits/test";
import teams from "@clipin/convex-teams/test";
import limiter from "@convex-dev/rate-limiter/test";
import stripeTest from "@convex-dev/stripe/test";
import workflow from "@convex-dev/workflow/test";
import { estimate, models } from "@embota/press";
import { type Fault, weights } from "@embota/world-science";
import { UnsuitableSubject } from "@embota/world-science/engine";
import { notes, order } from "@embota/world-science/sample";
import { convexTest } from "convex-test";
import sharp from "sharp";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest";
import { offers, sciencePlan } from "./catalog";
import { api, internal } from "./convex/_generated/api";
import { packs } from "./convex/redraws";
import schema from "./convex/schema";
import type { prefix } from "./convex/storage";

const modules = import.meta.glob("./convex/**/*.ts");
const realImmediate = setImmediate;
const files = new Map<string, Uint8Array>();
const calls = vi.hoisted(() => ({
  write: vi.fn(),
  inspect: vi.fn(),
  finishPage: vi.fn(),
  typeset: vi.fn(),
  illustrate: vi.fn(),
}));
vi.mock("@embota/world-science/engine", async (original) => {
  const { illustrate: _, ...engine } = calls;
  return {
    ...(await original<typeof import("@embota/world-science/engine")>()),
    ...engine,
  };
});
vi.mock("@embota/press/ai", async (original) => ({
  ...(await original<typeof import("@embota/press/ai")>()),
  illustrate: calls.illustrate,
  openDesk: () => ({ usage: () => estimate("gpt-6-luna", 1000, 1000) }),
}));
vi.mock("./convex/storage", async (original) => {
  const real = await original<typeof import("./convex/storage")>();
  return {
    ...real,
    storage: (scope: Parameters<typeof prefix>[0]) => ({
      put: async (key: string, bytes: Uint8Array) => files.set(key, bytes),
      read: async (key: string) => {
        const bytes = files.get(key);
        if (!bytes) throw Error("Missing file");
        return bytes;
      },
      clear: async () => {
        for (const key of files.keys())
          if (key.startsWith(real.prefix(scope))) files.delete(key);
      },
      copy: async (target: Parameters<typeof prefix>[0]) => {
        const path = real.prefix(scope);
        const keys = [...files.keys()].filter((key) => key.startsWith(path));
        for (const key of keys) {
          const bytes = files.get(key);
          if (bytes)
            files.set(real.prefix(target) + key.slice(path.length), bytes);
        }
        return keys;
      },
    }),
  };
});
const ask = {
  request: order.request,
  age: order.age,
  language: order.language,
  style: order.style,
};
const clean = { faults: [] as Fault[], corrections: [] as string[] };
const wrong = (text: string, weight: number) => ({
  faults: [{ text, weight }],
  corrections: [`Repair: ${text}`],
});
function setup() {
  const t = convexTest(schema, modules);
  teams.register(t);
  credits.register(t);
  workflow.register(t);
  stripeTest.register(t);
  limiter.register(t);
  const parent = t.withIdentity({ subject: "user_1" });
  return {
    t,
    parent,
    other: t.withIdentity({ subject: "user_2" }),
    // The sample plan is shorter than a real book.
    begin: async () => {
      const bookId = await parent.mutation(api.science.books.create, ask);
      await t.run((ctx) =>
        ctx.db.patch("books", bookId, { targetPageCount: order.pages }),
      );
      return bookId;
    },
    // Skip to the next job only when no job runs. Meanwhile the clock crawls.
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
        if (waited) continue;
        if (!vi.getTimerCount()) return;
        vi.advanceTimersToNextTimer();
      }
    },
  };
}
const paintings = () => calls.illustrate.mock.calls.length;
let picture: Uint8Array;
beforeAll(async () => {
  picture = new Uint8Array(
    await sharp({
      create: { width: 64, height: 64, channels: 3, background: "#88aacc" },
    })
      .jpeg()
      .toBuffer(),
  );
  vi.useFakeTimers();
});
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv(
    "CONVEX_SITE_URL",
    "https://acrobatic-possum-399.eu-west-1.convex.site",
  );
  vi.stubEnv("STRIPE_SECRET_KEY", undefined);
  vi.stubEnv("PLUNK_TEST_MODE", "true");
  vi.resetAllMocks();
  files.clear();
  calls.write.mockImplementation(async (name: keyof typeof notes) =>
    structuredClone(notes[name]),
  );
  calls.inspect.mockResolvedValue(clean);
  calls.finishPage.mockImplementation(async (plan, page: number) => {
    const diagram = plan.book.spreads[page - 1].diagram;
    return {
      labels: [{ word: "núcleo", x: 0.5, y: 0.5 }],
      problems: [],
      ...(diagram ? { bytes: picture, side: 64 } : {}),
    };
  });
  calls.typeset.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  calls.illustrate.mockImplementation(async () => ({
    value: picture,
    type: "jpg",
    width: 64,
    height: 64,
    usage: estimate(models.final, 0, 0, 1),
  }));
});
afterEach(() => {
  vi.clearAllTimers();
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test("any signed-in parent can order a science book and invalid orders fail", async () => {
  const { other, parent, t } = setup();
  await expect(
    parent.mutation(api.science.books.create, { ...ask, age: 40 }),
  ).rejects.toThrow("Check your question");
  expect(await t.run((ctx) => ctx.db.query("books").collect())).toEqual([]);
  const bookId = await other.mutation(api.science.books.create, ask);
  expect(await other.query(api.science.books.get, { bookId })).toMatchObject({
    book: { status: "writing" },
  });
});

test("when billing is enabled, payment starts the book and queues the ready email", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
  const { t, parent, flush, begin } = setup();
  const bookId = await begin();
  const get = () => parent.query(api.science.books.get, { bookId });
  const draft = await get();
  expect(draft).toMatchObject({ book: { status: "draft" } });
  expect(draft?.pendingPlan).toBeUndefined();
  expect(calls.write).not.toHaveBeenCalled();
  await expect(
    parent.mutation(internal.billing.reserve, {
      bookId,
      plan: "mini",
      locale: "es",
    }),
  ).rejects.toThrow("unavailable for this book");
  await expect(
    parent.mutation(internal.billing.reserve, {
      bookId,
      plan: "pro",
      locale: "es",
    }),
  ).rejects.toThrow("unavailable for this book");
  const order = await parent.mutation(internal.billing.reserve, {
    bookId,
    plan: sciencePlan,
    locale: "es",
  });
  expect(await get()).toMatchObject({
    pendingPlan: sciencePlan,
    buyer: true,
    canCancelCheckout: true,
  });
  await t.mutation(internal.billing.bind, {
    orderId: order._id,
    sessionId: "cs_test_science",
  });
  await t.mutation(internal.billing.settle, {
    orderId: order._id,
    sessionId: "cs_test_science",
    paid: true,
    cents: order.cents,
    currency: "eur",
    orgId: order.workspaceId,
    bookId,
    plan: sciencePlan,
  });
  const started = await get();
  expect(started).toMatchObject({ book: { status: "writing" } });
  expect(started?.pendingPlan).toBeUndefined();
  await flush();
  expect(await get()).toMatchObject({ book: { status: "ready" } });
  const saved = await t.run((ctx) => ctx.db.get("books", bookId));
  expect(saved).toMatchObject({
    edition: sciencePlan,
    redraws: offers[sciencePlan].redraws,
  });
  const paid = await t.run((ctx) => ctx.db.get("orders", order._id));
  expect(paid?.readyEmail).toBe("test");
  expect(
    await t.query(internal.delivery.recipient, { orderId: order._id }),
  ).toBeNull();
});

test("a question becomes a finished book", async () => {
  const { t, parent, other, flush, begin } = setup();
  const bookId = await begin();
  const get = () => parent.query(api.science.books.get, { bookId });
  expect(await get()).toMatchObject({ book: { status: "writing" } });
  await flush();
  const story = await get();
  expect(story).toMatchObject({
    book: { status: "ready", title: notes.check.book.title },
    checks: [],
    canEdit: true,
    inLine: false,
  });
  expect(story?.written).toHaveLength(9);
  expect(story?.pages.map((p) => p.page)).toEqual([1, 2, 3, 4]);
  expect(story?.pictures.painted).toBe(story?.pictures.planned);
  // One painting for each picture, because the reviewer accepted all of them.
  expect(paintings()).toBe(story?.pictures.planned);
  expect(story?.book.coverKey).toContain("/science/cover-v1");
  expect(files.has(story?.pdfKey ?? "")).toBe(true);
  // The browser never gets the prompts.
  expect(JSON.stringify(story)).not.toContain("Drawing technique");
  expect(await other.query(api.science.books.get, { bookId })).toBeNull();
  // The sheet comes first, and the scenes copy it.
  const [first, ...rest] = calls.illustrate.mock.calls.map(([a]) => a);
  expect(first.images).toEqual([]);
  expect(rest.some((a) => a.images.length === 1)).toBe(true);
  const saved = await t.run((ctx) => ctx.db.get("books", bookId));
  const events = await t.run((ctx) => ctx.db.query("usageEvents").collect());
  expect(saved?.activeWorkflowId).toBeUndefined();
  expect(saved?.totalCostMicros).toBe(
    events.reduce((n, e) => n + e.costMicros, 0),
  );
  expect(saved?.totalCostMicros).toBeGreaterThan(0);
});

test("a false picture is painted again and the best one is used", async () => {
  const { parent, flush, begin } = setup();
  let covers = 0;
  calls.inspect.mockImplementation(async (_plan, { id }) => {
    if (id !== "cover") return clean;
    covers++;
    return covers === 2
      ? wrong("Falta una tilde", weights.lettering)
      : wrong("Sobra un planeta", weights.science);
  });
  const bookId = await begin();
  await flush();
  const story = await parent.query(api.science.books.get, { bookId });
  expect(covers).toBe(3);
  expect(story?.book.status).toBe("ready");
  expect(story?.book.coverKey).toContain("cover-v2");
  // The painter hears what was wrong.
  expect(
    calls.illustrate.mock.calls.some(([a]) =>
      a.prompt.includes("Repair: Sobra un planeta"),
    ),
  ).toBe(true);
  // The parent gets the book, and what is still open.
  expect(story?.checks).toEqual([{ page: 0, text: "Falta una tilde" }]);
});

test("a page that teaches something false is painted once more", async () => {
  const { parent, flush, begin } = setup();
  const finish = calls.finishPage.getMockImplementation();
  let looks = 0;
  calls.finishPage.mockImplementation(async (plan, page, ...rest) => {
    const result = await finish?.(plan, page, ...rest);
    if (page !== 1) return result;
    looks++;
    return { ...result, problems: looks === 1 ? ["Hay dos núcleos"] : [] };
  });
  const bookId = await begin();
  await flush();
  const story = await parent.query(api.science.books.get, { bookId });
  expect(looks).toBe(2);
  expect(story?.book.status).toBe("ready");
  expect(story?.pages[0]?.key).toContain("page-1-v2");
  expect(story?.checks).toEqual([]);
  expect(paintings()).toBe((story?.pictures.planned ?? 0) + 1);
});

test("a doubt that stays goes to the parent with the book", async () => {
  const { parent, flush, begin } = setup();
  const finish = calls.finishPage.getMockImplementation();
  calls.finishPage.mockImplementation(async (...args) => ({
    ...(await finish?.(...args)),
    problems: args[1] === 1 ? ["Hay dos núcleos"] : [],
  }));
  const bookId = await begin();
  await flush();
  const story = await parent.query(api.science.books.get, { bookId });
  expect(story?.book.status).toBe("ready");
  expect(story?.pdfKey).toBeTruthy();
  expect(story?.checks).toEqual([{ page: 1, text: "Hay dos núcleos" }]);
});

test("a picture that is not for children never reaches the parent", async () => {
  const { t, parent, flush, begin } = setup();
  let bad = true;
  calls.inspect.mockImplementation(async (_plan, { id }) =>
    id === "page-1" && bad
      ? wrong("Una persona sin ropa", weights.unusable)
      : clean,
  );
  const bookId = await begin();
  await flush();
  const get = () => parent.query(api.science.books.get, { bookId });
  const stopped = await get();
  expect(stopped?.book).toMatchObject({
    status: "failed",
    failedStatus: "painting",
  });
  expect(stopped?.pages.map((p) => p.page)).not.toContain(1);
  // Another try keeps the text and the good pictures.
  const texts = calls.write.mock.calls.length;
  const before = paintings();
  bad = false;
  await parent.mutation(api.science.books.retry, { bookId });
  await flush();
  expect((await get())?.book.status).toBe("ready");
  expect(calls.write.mock.calls.length).toBe(texts);
  expect(paintings()).toBe(before + 1);
  const rows = await t.run((ctx) => ctx.db.query("sciencePictures").collect());
  expect(rows.filter((r) => r.picture === "page-1")).toHaveLength(4);
});

test("a subject that is not for children stops before any painting and accepts another question", async () => {
  const { parent, flush, begin } = setup();
  calls.write.mockRejectedValueOnce(new UnsuitableSubject());
  const bookId = await begin();
  await flush();
  const get = () => parent.query(api.science.books.get, { bookId });
  const story = await get();
  expect(story?.book).toMatchObject({
    status: "failed",
    refused: true,
    errorMessage: expect.stringContaining("another question"),
  });
  expect(calls.write).toHaveBeenCalledTimes(1);
  expect(calls.illustrate).not.toHaveBeenCalled();
  await expect(
    parent.mutation(api.science.books.retry, { bookId }),
  ).rejects.toThrow("changed");
  await parent.mutation(api.science.books.retry, {
    bookId,
    request: "¿Cómo vuelan los pájaros?",
  });
  await flush();
  expect(await get()).toMatchObject({
    book: { status: "ready", request: "¿Cómo vuelan los pájaros?" },
  });
});

test("a writer that fails is tried again without losing work", async () => {
  const { parent, flush, begin } = setup();
  let failures = 0;
  calls.write.mockImplementation(async (name: keyof typeof notes) => {
    if (name === "spine" && failures < 4) {
      failures++;
      throw Error("secret prompt");
    }
    return structuredClone(notes[name]);
  });
  const bookId = await begin();
  await flush();
  const get = () => parent.query(api.science.books.get, { bookId });
  expect((await get())?.book).toMatchObject({
    status: "failed",
    failedStatus: "writing",
  });
  expect((await get())?.written).toEqual(["intake", "research", "dossier"]);
  await parent.mutation(api.science.books.retry, { bookId });
  await flush();
  expect((await get())?.book.status).toBe("ready");
  expect(calls.write.mock.calls.filter(([n]) => n === "intake")).toHaveLength(
    1,
  );
});

test("story tools cannot change a science book", async () => {
  const { parent, flush, begin } = setup();
  const bookId = await begin();
  await expect(parent.mutation(api.assets.remove, { bookId })).rejects.toThrow(
    "Wait for processing",
  );
  await flush();
  await expect(
    parent.mutation(api.books.run, { bookId, action: { kind: "cover" } }),
  ).rejects.toThrow("can’t be changed here");
  await expect(
    parent.mutation(api.science.books.retry, { bookId }),
  ).rejects.toThrow("changed");
});

test("a deleted book leaves nothing behind", async () => {
  const { t, parent, flush, begin } = setup();
  const bookId = await begin();
  await flush();
  expect(files.size).toBeGreaterThan(0);
  await parent.mutation(api.assets.remove, { bookId });
  await flush();
  expect(files.size).toBe(0);
  for (const table of [
    "books",
    "scienceNotes",
    "sciencePictures",
    "sciencePages",
    "usageEvents",
    "bookExports",
  ] as const)
    expect(await t.run((ctx) => ctx.db.query(table).collect())).toEqual([]);
});

test("a finished book moves to a shared library with all its files", async () => {
  const { t, parent, flush, begin } = setup();
  const bookId = await begin();
  await flush();
  const { workspaceId } = await parent.mutation(api.workspaces.create, {
    name: "School",
  });
  await parent.action(api.moves.move, { bookId, workspaceId });
  await flush();
  const story = await parent.query(api.science.books.get, { bookId });
  expect(story?.library.workspaceId).toBe(workspaceId);
  const rows = await t.run((ctx) => ctx.db.query("sciencePictures").collect());
  const keys = [
    story?.book.coverKey,
    story?.pdfKey,
    ...(story?.pages ?? []).map((p) => p.key),
    ...rows.map((r) => r.key),
  ];
  expect(keys.length).toBeGreaterThan(10);
  for (const key of keys) {
    expect(key).toContain(workspaceId);
    expect(files.has(key ?? "")).toBe(true);
  }
  expect([...files.keys()].every((key) => key.includes(workspaceId))).toBe(
    true,
  );
});

const finishedBook = async () => {
  const s = setup();
  const bookId = await s.begin();
  await s.flush();
  const editor = async () => {
    const found = await s.parent.query(api.science.edits.get, { bookId });
    if (!found) throw Error("Missing editor");
    return found;
  };
  const get = () => s.parent.query(api.science.books.get, { bookId });
  return { ...s, bookId, editor, get };
};
test("a parent changes the words and names, and prints the book again", async () => {
  const { parent, other, flush, bookId, editor, get } = await finishedBook();
  const { text, revision, spreads } = await editor();
  expect(spreads.map((s) => s.isDiagram)).toEqual([false, true, false, false]);
  expect(spreads[0]?.sources).toEqual([
    { title: "Atoms", url: "https://www.example.org/atoms" },
  ]);
  const [first] = text.spreads;
  if (!first) throw Error("Missing spread");
  first.body = "Todo está hecho de piezas diminutas.";
  const change = {
    bookId,
    revision,
    text: { ...text, title: "Piezas diminutas" },
    names: [{ page: 1, labels: [{ word: " corazón ", x: 0.2, y: 0.4 }] }],
  };
  await expect(other.mutation(api.science.edits.save, change)).rejects.toThrow(
    "Book unavailable",
  );
  await expect(
    parent.mutation(api.science.edits.save, {
      ...change,
      text: { ...text, title: "" },
    }),
  ).rejects.toThrow("empty or too long");
  await expect(
    parent.mutation(api.science.edits.save, {
      ...change,
      names: [{ page: 1, labels: [{ word: "fuera", x: 1.4, y: 0 }] }],
    }),
  ).rejects.toThrow("Check the names");
  expect((await get())?.pdfIsOld).toBe(false);
  await parent.mutation(api.science.edits.save, change);
  await expect(parent.mutation(api.science.edits.save, change)).rejects.toThrow(
    "changed",
  );
  expect(await editor()).toMatchObject({
    revision: revision + 1,
    text: {
      title: "Piezas diminutas",
      spreads: [{ body: first.body }, {}, {}, {}],
    },
    spreads: [{ labels: [{ word: "corazón", x: 0.2, y: 0.4 }] }, {}, {}, {}],
  });
  expect(await get()).toMatchObject({
    book: { title: "Piezas diminutas", status: "ready" },
    pdfIsOld: true,
  });
  const before = (await get())?.pdfKey;
  const painted = paintings();
  await parent.mutation(api.science.edits.makePdf, { bookId });
  expect((await get())?.pdfKey).toBe(before);
  await flush();
  const after = await get();
  expect(after).toMatchObject({ book: { status: "ready" }, pdfIsOld: false });
  expect(after?.pdfKey).not.toBe(before);
  const [plan, , pages] = calls.typeset.mock.lastCall ?? [];
  expect(plan.book.spreads[0].body).toBe(first.body);
  expect(pages[0].labels[0].word).toBe("corazón");
  expect(paintings()).toBe(painted);
});

test("a parent changes one picture and can go back", async () => {
  const { parent, flush, bookId, editor, get } = await finishedBook();
  const before = await editor();
  const painted = paintings();
  // The reviewer likes the new picture less, but the parent asked for it.
  calls.inspect.mockResolvedValue(wrong("Sobra una nube", weights.science));
  await parent.mutation(api.science.edits.repaint, {
    bookId,
    page: 1,
    note: "Pon un gato",
  });
  expect((await get())?.book).toMatchObject({
    status: "painting",
    changing: true,
  });
  await expect(
    parent.mutation(api.science.edits.repaint, { bookId, page: 2 }),
  ).rejects.toThrow("Wait for the current operation");
  await flush();
  const after = await editor();
  expect(paintings()).toBe(painted + 1);
  const [asked] = calls.illustrate.mock.lastCall ?? [];
  expect(asked.prompt).toContain("Pon un gato");
  // The sheet and the picture that was there.
  expect(asked.images).toHaveLength(2);
  expect(after.redraws).toBe(before.redraws - 1);
  expect(after.spreads[0]?.key).toContain("page-1-v2");
  expect(after.spreads[0]?.versions.map((v) => v.current)).toEqual([
    true,
    false,
  ]);
  expect(await get()).toMatchObject({
    pdfIsOld: true,
    checks: [{ page: 1, text: "Sobra una nube" }],
  });
  const [, old] = after.spreads[0]?.versions ?? [];
  if (!old) throw Error("Missing version");
  await parent.mutation(api.science.edits.restore, {
    bookId,
    pictureId: old._id,
  });
  await flush();
  const back = await editor();
  expect(back.spreads[0]?.key).toBe(before.spreads[0]?.key);
  expect(back.redraws).toBe(after.redraws);
  expect(paintings()).toBe(painted + 1);
  expect((await get())?.checks).toEqual([]);
});

test("the cover and the parts of a diagram can change too, using packs after included redraws", async () => {
  const { t, parent, flush, bookId, editor, get } = await finishedBook();
  await parent.mutation(api.science.edits.repaint, { bookId, page: 0 });
  await flush();
  expect((await get())?.book.coverKey).toContain("cover-v2");
  const [, first] = (await editor()).cover.versions;
  if (!first) throw Error("Missing version");
  await parent.mutation(api.science.edits.restore, {
    bookId,
    pictureId: first._id,
  });
  expect((await get())?.book).toMatchObject({
    status: "ready",
    coverKey: first.key,
  });
  const old = (await editor()).spreads[1]?.key;
  await parent.mutation(api.science.edits.repaint, { bookId, page: 2 });
  await flush();
  expect((await editor()).spreads[1]?.key).not.toBe(old);
  expect((await editor()).redraws).toBe(0);
  await expect(
    parent.mutation(api.science.edits.repaint, { bookId, page: 3 }),
  ).rejects.toThrow("No redraws left");
  const book = await t.run((ctx) => ctx.db.get("books", bookId));
  if (!book) throw Error("Missing book");
  await t.run((ctx) =>
    packs.grant(ctx, {
      owner: book.workspaceId,
      amount: 1,
      key: "test-pack",
      reference: "order_1",
      reason: "Test pack",
    }),
  );
  expect((await editor()).packs).toBe(1);
  await parent.mutation(api.science.edits.repaint, { bookId, page: 3 });
  await flush();
  expect((await editor()).packs).toBe(0);
  await expect(
    parent.mutation(api.science.edits.repaint, { bookId, page: 3 }),
  ).rejects.toThrow("No redraws left");
});

test("a new picture that nobody may see keeps the old one and costs nothing", async () => {
  const { t, parent, flush, bookId, editor, get } = await finishedBook();
  const before = await editor();
  calls.inspect.mockResolvedValue(wrong("Sangre", weights.unusable));
  await parent.mutation(api.science.edits.repaint, { bookId, page: 1 });
  await flush();
  expect(await get()).toMatchObject({
    book: {
      status: "ready",
      changing: false,
      errorMessage: expect.stringContaining("No redraw was used"),
    },
    pdfIsOld: false,
  });
  expect(await editor()).toEqual(before);
  const book = await t.run((ctx) => ctx.db.get("books", bookId));
  expect(book?.pendingRedraw).toBeUndefined();
});

test("a parent closes a doubt", async () => {
  const s = setup();
  const finish = calls.finishPage.getMockImplementation();
  calls.finishPage.mockImplementation(async (...args) => ({
    ...(await finish?.(...args)),
    problems: args[1] === 1 ? ["Hay dos núcleos"] : [],
  }));
  const bookId = await s.begin();
  await s.flush();
  const get = () => s.parent.query(api.science.books.get, { bookId });
  const [check] = (await get())?.checks ?? [];
  if (!check) throw Error("Missing check");
  await s.parent.mutation(api.science.edits.dismiss, { bookId, ...check });
  expect((await get())?.checks).toEqual([]);
});

test("each world has its own shelf in one library", async () => {
  const { t, parent, bookId } = await finishedBook();
  const book = await t.run((ctx) => ctx.db.get("books", bookId));
  if (!book) throw Error("Missing book");
  const { _id, _creationTime, world: _, ...story } = book;
  await t.run((ctx) => ctx.db.insert("books", story));
  await t.run((ctx) => ctx.db.insert("books", { ...story, world: "stories" }));
  const { workspaceId } = book;
  const shelf = async (world?: "stories" | "science") => {
    const { page } = await parent.query(api.books.list, {
      workspaceId,
      world,
      paginationOpts: { numItems: 10, cursor: null },
    });
    return page.map((b) => b.world).sort();
  };
  expect(await shelf()).toEqual(["science", "stories", "stories"]);
  expect(await shelf("stories")).toEqual(["stories", "stories"]);
  expect(await shelf("science")).toEqual(["science"]);
});
