import { expect, test } from "bun:test";
import type { Desk } from "@embota/press/ai";
import { removeFrame } from "@embota/press/frame";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { clusters, compose, type Diagram, layout, usable } from "./diagram";
import {
  finishPage,
  inspect,
  openPlan,
  pictures,
  typeset,
  write,
} from "./engine";
import {
  applyEdit,
  best,
  editOf,
  editSchema,
  openPoints,
  orderSchema,
  weights,
  writingSteps,
} from "./index";
import { placeNames } from "./layout";
import { missingTerms } from "./newsroom";
import { notesSchema, textSchema } from "./plan";
import { notes, order } from "./sample";

// Answers in order, and remembers every question.
function desk(...answers: unknown[]) {
  const asked: string[] = [];
  const fake: Desk = {
    async ask({ schema, prompt }) {
      asked.push(prompt);
      if (!answers.length) throw Error("Unexpected question");
      return schema.parse(answers.shift());
    },
    search: async () => notes.research,
    usage: () => ({
      model: "test",
      inputTokens: 0,
      outputTokens: 0,
      imageCount: 0,
      costMicros: 0,
    }),
  };
  return { fake, asked };
}
const diagram = notes.visuals.visuals[1]?.diagram as Diagram;
const flat = (background: string, width = 300, height = width) =>
  sharp({ create: { width, height, channels: 3, background } });
async function ballSheet() {
  const ball = (color: string, x: number) =>
    `<circle cx="${x}" cy="150" r="80" fill="${color}"/>`;
  return new Uint8Array(
    await flat("#ff00ff", 600, 300)
      .composite([
        {
          // The painter put the second part first.
          input: Buffer.from(
            `<svg width="600" height="300">${ball("#3355cc", 150)}${ball("#dd3322", 450)}</svg>`,
          ),
        },
      ])
      .png()
      .toBuffer(),
  );
}
const sorted = {
  parts: [
    { image: 0, part: 1, wrong: null },
    { image: 1, part: 0, wrong: null },
  ],
};

test("science books are for ages 3 to 12", () => {
  expect(orderSchema.safeParse({ ...order, age: 12 }).success).toBe(true);
  expect(orderSchema.safeParse({ ...order, age: 13 }).success).toBe(false);
});
test("the saved notes have one result for each step", () => {
  expect(Object.keys(notesSchema.shape)).toEqual([...writingSteps]);
  expect(() => notesSchema.parse(notes)).not.toThrow();
});
test("a step does not start without the results before it", async () => {
  const { fake } = desk();
  await expect(write("draft", order, {}, fake)).rejects.toThrow(
    "draft needs intake",
  );
});
test("older readers get the scientific words and never a small guide", async () => {
  const { fake, asked } = desk(notes.draft, notes.draft);
  await write("draft", order, notes, fake);
  expect(asked[0]).toContain("There is no character");
  expect(asked[0]).toContain("85 to 115 words");
  expect(asked[0]).toContain('["neutrón","elemento"]');
  await write("draft", { ...order, age: 6 }, notes, fake);
  expect(asked[1]).toContain("A small guide travels");
  expect(asked[1]).toContain("40 to 60 words");
});
test("a missing scientific word is found, and a plural or accent is not a problem", () => {
  const book = { spreads: notes.edit.spreads };
  expect(missingTerms(["neutrón", "elementos", "Núcleo"], book)).toEqual([]);
  expect(missingTerms(["quark", "número atómico"], book)).toEqual([
    "quark",
    "número atómico",
  ]);
});
test("a missing word goes to the writer, who changes only that page", async () => {
  const [first] = notes.edit.spreads;
  const spread = { ...first, heading: "Nuevo", body: "Un quark es diminuto." };
  const { spreads: _, ...rest } = notes.edit;
  const none = { problems: [] };
  const { fake, asked } = desk(
    none,
    none,
    none,
    { ...rest, title: "Los quarks", spreads: [{ number: 3, spread }] },
    none,
    none,
    none,
  );
  const intake = { ...notes.intake, terms: ["quark"] };
  const result = notesSchema.shape.check.parse(
    await write("check", order, { ...notes, intake }, fake),
  );
  expect(asked[3]).toContain('never uses the word \\"quark\\"');
  expect(result.book.title).toBe("Los quarks");
  expect(result.book.spreads.map((s) => s.heading)).toEqual([
    "Página 1",
    "Página 2",
    "Nuevo",
    "Página 4",
  ]);
  expect(result.rounds).toHaveLength(2);
});
test("only two pages can close with a question", async () => {
  const none = { problems: [] };
  const { spreads, ...rest } = notes.edit;
  const asking = spreads.map((s) => ({ ...s, body: `${s.body} ¿Y ahora?` }));
  const { fake, asked } = desk(
    none,
    none,
    none,
    {
      ...rest,
      spreads: spreads.map((spread, i) => ({ number: i + 1, spread })),
    },
    none,
    none,
    none,
  );
  const edit = { ...rest, spreads: asking };
  await write("check", order, { ...notes, edit }, fake);
  expect(asked[3]?.split("Remove this question")).toHaveLength(
    asking.length - 1,
  );
});
test("a fact needs a page from the real search", async () => {
  const invented = notes.dossier.facts.map((f, i) => ({
    ...f,
    sourceUrls: [i ? "https://www.example.org/atoms" : "https://invented.org"],
  }));
  const { fake } = desk({ ...notes.dossier, facts: invented });
  await expect(write("dossier", order, notes, fake)).rejects.toThrow(
    "Too few facts",
  );
});
test("a diagram that code cannot draw becomes a painted scene", () => {
  expect(usable(diagram)).toEqual(diagram);
  expect(usable({ ...diagram, groups: [] })).toBeNull();
  expect(
    usable({ ...diagram, groups: [{ word: "x", counts: [6] }] }),
  ).toBeNull();
  expect(usable({ ...diagram, kind: "orbit" })).toBeNull();
});
test("every part of a group is counted, visible and on the page", () => {
  const groups = clusters(diagram);
  const count = (group: number, part: number) =>
    groups[group]?.balls.filter((b) => b.part === part).length;
  expect([count(0, 0), count(0, 1)]).toEqual([1, 0]);
  expect([count(1, 0), count(1, 1)]).toEqual([6, 6]);
  const balls = groups.flatMap((g) => g.balls);
  for (const [i, a] of balls.entries()) {
    expect(Math.min(a.x, a.y) - a.r).toBeGreaterThan(0);
    expect(Math.max(a.x, a.y) + a.r).toBeLessThan(1);
    for (const b of balls.slice(i + 1))
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(
        (a.r + b.r) * 0.9,
      );
  }
});
test("eight planets keep their order and stay on the page", () => {
  const [part] = diagram.parts;
  if (!part) throw Error("Missing part");
  const sizes = [109, 0.38, 0.95, 1, 0.53, 11.2, 9.4, 4, 3.9];
  const [sun, ...planets] = layout({
    ...diagram,
    kind: "orbit",
    groups: [],
    parts: sizes.map((size) => ({ ...part, size })),
  });
  const far = planets.map((p) =>
    Math.hypot(p.x - (sun?.x ?? 0), p.y - (sun?.y ?? 0)),
  );
  expect(planets).toHaveLength(8);
  expect(far).toEqual([...far].sort((a, b) => a - b));
  expect(planets.every((p) => p.x < 1 && p.y > 0)).toBe(true);
});
test("code finds out which painted part is which", async () => {
  const backdrop = new Uint8Array(await flat("#eeeeee").png().toBuffer());
  const { bytes, labels } = await compose(
    diagram,
    { parts: await ballSheet(), backdrop, order: [1, 0] },
    "#000000",
  );
  const proton = labels.find((l) => l.word === "protón");
  if (!proton) throw Error("Missing name");
  const { data, info } = await sharp(bytes)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at =
    (Math.round(proton.y * info.height) * info.width +
      Math.round(proton.x * info.width)) *
    info.channels;
  expect(data[at]).toBeGreaterThan(180);
  expect(data[at + 2]).toBeLessThan(90);
  expect(labels.map((l) => l.word)).toEqual([
    "núcleo de hidrógeno",
    "núcleo de carbono",
    "protón",
    "neutrón",
  ]);
});
test("a picture list has two pictures for a diagram and one for a scene", () => {
  const list = pictures(openPlan(order, notes));
  expect(list.map((p) => p.id)).toEqual([
    "sheet",
    "cover",
    "page-1",
    "page-2-parts",
    "page-2-back",
    "page-3",
    "page-4",
  ]);
  expect(list[2]?.prompt).toContain("visible pencil strokes");
});
test("a second look confirms an unsuitable picture, and an unsure doubt never counts", async () => {
  const plan = openPlan(order, notes);
  const picture = pictures(plan)[2];
  if (!picture) throw Error("Missing picture");
  const issue = {
    problem: "Problema",
    correction: "Fix",
    certain: false,
    wouldMislead: false,
  };
  const faults = async (visible: string[]) => {
    const { fake } = desk(
      {
        claims: [],
        issues: [
          { ...issue, kind: "unsuitable" },
          { ...issue, kind: "science" },
        ],
      },
      { people: "", visible },
    );
    const art = new Uint8Array();
    return (await inspect(plan, picture, art, undefined, fake)).faults;
  };
  expect(await faults(["bare belly", "bare arm or leg"])).toEqual([
    { text: "Problema", weight: 100 },
  ]);
  expect(await faults(["bare arm or leg", "organs"])).toEqual([]);
});
test("the last check hears the exact numbers of a diagram", async () => {
  const backdrop = new Uint8Array(await flat("#eeeeee").png().toBuffer());
  const sheet = await ballSheet();
  const { fake, asked } = desk(sorted, {
    sees: "Two nuclei",
    problems: [{ problem: "Sobra un protón", serious: true }],
    misplaced: [],
  });
  const page = await finishPage(
    openPlan(order, notes),
    2,
    async (id) => (id.endsWith("parts") ? sheet : backdrop),
    fake,
  );
  expect(asked[1]).toContain('["6 protón","6 neutrón"]');
  expect(page.problems).toEqual(["Sobra un protón"]);
});
test("a wrong name is tried again and then left out", async () => {
  const art = new Uint8Array(await flat("#eeeeee").png().toBuffer());
  const point = { points: [{ index: 0, visible: true, x: 500, y: 500 }] };
  const wrong = { rings: [{ index: 0, inside: "paper", correct: false }] };
  const round = [point, point, wrong];
  const { fake } = desk(...round, ...round, ...round, {
    sees: "",
    problems: [],
    misplaced: [],
  });
  const page = await finishPage(
    openPlan(order, notes),
    1,
    async () => art,
    fake,
  );
  expect(page.labels).toEqual([]);
});
test("the last check removes a name that points at nothing", async () => {
  const art = new Uint8Array(await flat("#eeeeee").png().toBuffer());
  const plan = openPlan(order, notes);
  const word = plan.book.spreads[0]?.labels[0]?.word;
  if (!word) throw Error("The sample needs a name on page 1");
  const point = { points: [{ index: 0, visible: true, x: 500, y: 500 }] };
  const right = { rings: [{ index: 0, inside: "the part", correct: true }] };
  const names = async (misplaced: string[]) => {
    const { fake } = desk(point, point, right, {
      sees: "",
      problems: [],
      misplaced,
    });
    const page = await finishPage(plan, 1, async () => art, fake);
    return page.labels.map((l) => l.word);
  };
  expect(await names([])).toEqual([word]);
  expect(await names([word])).toEqual([]);
});
test("a printed name never covers another name or a point", () => {
  const at = (word: string, x: number, y: number, under?: boolean) => ({
    word,
    x,
    y,
    under,
  });
  const { lines, under } = placeNames(
    [
      at("uno", 0.1, 0.5),
      at("dos", 0.12, 0.52),
      at("tres", 0.9, 0.5),
      at("grupo", 0.1, 0.47, true),
    ],
    (word) => word.length * 8,
  );
  const all = [...lines, ...under];
  expect(all).toHaveLength(4);
  for (const [i, a] of all.entries())
    for (const b of all.slice(i + 1))
      expect(
        a.left + a.width <= b.left ||
          b.left + b.width <= a.left ||
          Math.abs(a.top - b.top) >= 24,
      ).toBe(true);
});
test("the book has a cover, every page and one page to try and to learn", async () => {
  const art = new Uint8Array(await flat("#eeeeee").png().toBuffer());
  const pdf = await typeset(
    openPlan(order, notes),
    art,
    [1, 2, 3, 4].map(() => ({
      art,
      labels: [{ word: "núcleo", x: 0.5, y: 0.5 }],
    })),
  );
  const doc = await PDFDocument.load(pdf);
  expect(doc.getPageCount()).toBe(6);
  expect(doc.getTitle()).toBe("Dentro del átomo");
});

test("a paper border is cut off, and a scene without one stays the same", async () => {
  const scene = await flat("#225577", 360).png().toBuffer();
  const framed = new Uint8Array(
    await flat("#f6f1e4", 400)
      .composite([{ input: scene, left: 20, top: 20 }])
      .png()
      .toBuffer(),
  );
  const cut = sharp(await removeFrame(framed));
  expect(await cut.metadata()).toMatchObject({ width: 400, height: 400 });
  const { channels } = await cut.stats();
  expect(channels.slice(0, 3).map((c) => [c.min, c.max])).toEqual([
    [34, 34],
    [85, 85],
    [119, 119],
  ]);
  // A dark sky has equal corners, and a snowfield is light everywhere.
  for (const color of ["#0a1020", "#f4f6fa"]) {
    const art = new Uint8Array(await flat(color, 400).png().toBuffer());
    expect(await removeFrame(art)).toBe(art);
  }
});
test("a group that is one thing has its name only once", async () => {
  const [ball, other] = diagram.parts;
  if (!ball || !other) throw Error("Missing parts");
  const alone: Diagram = {
    ...diagram,
    parts: [ball, { ...other, word: "electrón" }],
    groups: [
      { word: "protón pequeño", counts: [3, 0] },
      { word: "Electrón", counts: [0, 1] },
    ],
  };
  const { labels } = await compose(
    alone,
    {
      parts: await ballSheet(),
      backdrop: new Uint8Array(await flat("#dddddd").png().toBuffer()),
      order: [1, 0],
    },
    "#111111",
  );
  expect(labels.map((l) => l.word)).toEqual([
    "protón pequeño",
    "Electrón",
    ball.word,
  ]);
});
test("a parent changes the words and the sources stay", () => {
  const { book } = notes.check;
  const edit = editOf(book);
  expect(applyEdit(book, edit)).toEqual(book);
  const [first] = edit.spreads;
  if (!first) throw Error("Missing spread");
  first.body = "  Todo está hecho de piezas diminutas.  ";
  first.aside = "¡Tú también!";
  const text = applyEdit(book, editSchema.parse(edit));
  expect(textSchema.parse(text)).toEqual(text);
  expect(text.spreads[0]).toEqual({
    heading: "Página 1",
    body: "Todo está hecho de piezas diminutas.",
    aside: "¡Tú también!",
    factIds: ["f1"],
  });
  // The PDF uses the new words, and the notes of the engine are the same.
  const plan = openPlan(order, { ...notes, text });
  expect(plan.book.spreads[0]?.body).toBe(text.spreads[0]?.body);
  expect(plan.book.spreads[1]?.scene).toBeTruthy();
  expect(openPlan(order, notes).book.title).toBe(book.title);
});
test("a doubt goes away when the parent changes the sentence", () => {
  const { book } = notes.check;
  const check = {
    book,
    rounds: [
      [],
      [],
      [
        {
          where: 2,
          quote: "alrededor hay electrones",
          kind: "misleading" as const,
          fix: "Hay una nube.",
        },
      ],
    ],
  };
  expect(openPoints(check, book, [], [])).toEqual([
    { page: 2, text: "«alrededor hay electrones» → Hay una nube." },
  ]);
  const edit = editOf(book);
  const [, second] = edit.spreads;
  if (!second) throw Error("Missing spread");
  second.body = "Los electrones forman una nube.";
  expect(openPoints(check, applyEdit(book, edit), [], [])).toEqual([]);
});
test("the picture that a parent chose wins, unless nobody may see it", () => {
  const good = { id: 1, faults: [] };
  const chosen = { id: 2, faults: [{ text: "?", weight: 10 }], picked: 5 };
  const bad = {
    id: 3,
    faults: [{ text: "!", weight: weights.unusable }],
    picked: 9,
  };
  expect(best([chosen, good])?.id).toBe(2);
  expect(best([good, chosen, bad])?.id).toBe(2);
  expect(best([{ ...good, picked: 7 }, chosen])?.id).toBe(1);
});
