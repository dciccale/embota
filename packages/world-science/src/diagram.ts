import type { Desk } from "@embota/press/ai";
import { cut, key, type Piece } from "@embota/press/cut";
import sharp from "sharp";
import { z } from "zod";
import type { Anchor } from "./layout";

// A painter model cannot keep order, counts or scale. Here it paints only the parts.
// Code decides where each part goes, how large it is, how many there are and what its name is.
const text = z.string().trim().min(1);
export const diagramSchema = z.object({
  kind: z.enum(["orbit", "row", "zoom", "count"]),
  parts: z
    .array(
      z.object({
        word: text
          .max(40)
          .describe("The name to print, in the language of the book"),
        design: text
          .max(500)
          .describe(
            "English: shape, colours and surface, so a painter can paint it alone and a reviewer can recognise it",
          ),
        size: z
          .number()
          .positive()
          .describe("Real size in one common unit for all parts"),
        glows: z.boolean().describe("It gives its own light"),
        placeInNext: z
          .object({
            x: z.number().min(-0.85).max(0.85),
            y: z.number().min(-0.85).max(0.85),
          })
          .nullable()
          .describe(
            "Only for zoom: where this place is inside the next one, from its centre. 0,0 is the centre, x 1 is the right edge, y 1 is the bottom edge",
          ),
      }),
    )
    .min(1)
    .max(10),
  groups: z
    .array(
      z.object({
        word: text
          .max(40)
          .describe("The name of the group, in the language of the book"),
        counts: z
          .array(z.number().int().min(0).max(24))
          .describe("How many of each part, in the order of parts"),
      }),
    )
    .max(4)
    .describe("Only for count. Otherwise empty"),
  backdrop: text
    .max(500)
    .describe(
      "English: a calm empty background for the parts, with no objects",
    ),
});
export type Diagram = z.output<typeof diagramSchema>;
const limits = {
  orbit: [3, 10],
  row: [2, 8],
  zoom: [2, 5],
  count: [1, 4],
} as const;
// The schema cannot say these rules. A page without a valid diagram gets a painted scene.
export function usable(d: Diagram | null) {
  if (!d) return null;
  const [low, high] = limits[d.kind];
  if (d.parts.length < low || d.parts.length > high) return null;
  if (d.kind !== "count") return { ...d, groups: [] };
  const complete = d.groups.every(
    (g) =>
      g.counts.length === d.parts.length &&
      g.counts.some(Boolean) &&
      sum(g.counts) <= 40,
  );
  const used = d.parts.every((_, i) => d.groups.some((g) => g.counts[i]));
  return d.groups.length && complete && used ? d : null;
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const advice = [
  "diagram: use it when the page is only true if an order, a number of things or a scale is exact. A painter always gets these wrong. Then code places the parts and prints every name, so labels must be empty, scene describes the finished page in general and mustShow has the parts. Otherwise it is null. Most spreads have a painted scene and not a diagram. Use each kind once at most.",
  "orbit: the first part is the centre and the others go around it, from the nearest to the farthest, each on its own path. Only for real orbits, never for electrons. row: a sequence in order, for example stages of growth, or exactly two things to compare in size. zoom: two to five places from small to enormous, where each one is inside the next. Each part of a zoom is a round window with a view that a child recognises. count: one to four groups that are made of a number of equal parts, such as the protons and neutrons of two nuclei. parts has each different part once, with clearly different colours, and groups says how many of each. A group that is one single thing has the same word as that part. Write names in lower case, except proper names, and never longer than four words.",
  "In a painted scene never show a cluster of equal things that a child can count, such as the particles of a nucleus, if the subject has one exact number of them. Cells, viruses, antibodies, stars and drops have no exact number, so a few or many are correct. Show a nucleus from far as one soft shape, or use count.",
].join(" ");

const plain =
  "No writing, letters, numbers, arrows, frames or signatures anywhere.";
export function partsPrompt(d: Diagram) {
  const n = d.parts.length;
  const what =
    d.kind === "zoom"
      ? `exactly ${n} separate round windows. Each window is one perfect circle filled to its edge with the view described`
      : n === 1
        ? "exactly one complete object"
        : `exactly ${n} separate objects, each one complete and painted only once`;
  return `Paint ${what}, spread evenly in rows with wide empty space between them, on one completely flat, uniform, pure magenta background (${key}). The magenta has no texture, stars, shadows, gradient or glow. Every object has a clean hard edge and never touches another one or the edge of the canvas. Paint all of them large and at about the same size. No light or glow around them. Never use magenta or pink inside an object. ${plain} In reading order: ${JSON.stringify(d.parts.map((p, i) => ({ number: i + 1, name: p.word, design: p.design })))}`;
}
export function backdropPrompt(d: Diagram) {
  return `Paint one calm, square, empty background that fills the entire canvas to all four edges. No objects, planets, people, animals, circles or rings. Keep it quiet and even, because other pictures go on top of it. ${plain} ${d.backdrop}`;
}

// Cut the parts out and find out which one is which. Never trust the order of the painter.
export async function sortParts(d: Diagram, sheet: Uint8Array, desk: Desk) {
  const pieces = await cut(sheet);
  if (pieces.length !== d.parts.length)
    return {
      faults: [
        `There must be exactly ${d.parts.length} separate parts on flat magenta, and ${pieces.length} were found.`,
      ],
      order: [],
    };
  const cells = await Promise.all(
    pieces.map((p) =>
      sharp(p.image)
        .resize(420, 420, { fit: "contain", background: "#777777" })
        .flatten({ background: "#777777" })
        .jpeg()
        .toBuffer(),
    ),
  );
  const { parts } = await desk.ask({
    schema: z.object({
      parts: z
        .array(
          z.object({
            image: z.number().int(),
            part: z.number().int(),
            wrong: z
              .string()
              .max(300)
              .nullable()
              .describe(
                "A clear false shape, colour or part, or writing. Null when it is acceptable",
              ),
          }),
        )
        .length(pieces.length),
    }),
    images: cells.map((c) => new Uint8Array(c)),
    prompt: `Each image shows one painted part of a children's science diagram. Images are numbered from 0 in order. Decide which part each image shows. Use every part once. Do not assume that they are in order. Artistic simplification is acceptable, and relative size does not matter here. ${JSON.stringify(d.parts.map((p, part) => ({ part, name: p.word, design: p.design })))}`,
  });
  const order = d.parts.map(
    (_, part) => parts.find((p) => p.part === part)?.image ?? -1,
  );
  const faults = parts.flatMap((p) =>
    p.wrong ? [`${d.parts[p.part]?.word}: ${p.wrong}`] : [],
  );
  if (new Set(order).size !== order.length || order.includes(-1))
    return {
      faults: [...faults, "Two parts look the same or one is missing."],
      order: [],
    };
  return { faults, order };
}

type Spot = { x: number; y: number; r: number };
// Keep the true order of sizes, and press a huge range into one that fits a page.
export function radii(sizes: number[], largest: number, limit: number) {
  const max = Math.max(...sizes);
  const range = max / Math.min(...sizes);
  const power = range > limit ? Math.log(limit) / Math.log(range) : 1;
  return sizes.map((s) => largest * (s / max) ** power);
}
// The same book must always get the same page.
function random(seed: number) {
  let n = seed;
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296;
    return n / 4294967296;
  };
}
// The height of a printed name.
const nameRoom = 0.052;
// From small at the bottom to enormous at the top, with room for each name. x, y, radius.
const windows: [number, number, number][][] = [
  [
    [0.24, 0.7, 0.17],
    [0.66, 0.33, 0.27],
  ],
  [
    [0.16, 0.78, 0.13],
    [0.47, 0.55, 0.18],
    [0.76, 0.24, 0.205],
  ],
  [
    [0.14, 0.82, 0.11],
    [0.42, 0.66, 0.14],
    [0.22, 0.27, 0.175],
    [0.73, 0.29, 0.225],
  ],
  [
    [0.12, 0.83, 0.095],
    [0.37, 0.8, 0.12],
    [0.69, 0.74, 0.145],
    [0.77, 0.27, 0.175],
    [0.29, 0.31, 0.225],
  ],
];
export function layout(d: Diagram): Spot[] {
  const count = d.parts.length;
  const sizes = d.parts.map((p) => p.size);
  if (d.kind === "zoom") {
    const spots = windows[count - 2];
    if (!spots) throw Error("A zoom has two to five places");
    return spots.map(([x, y, r]) => ({ x, y, r }));
  }
  if (d.kind === "row") {
    const rows = count > 4 ? 2 : 1;
    const per = Math.ceil(count / rows);
    const largest = count === 2 ? 0.215 : Math.min(0.4 / per, 0.17);
    return radii(sizes, largest, 2.6).map((r, i) => {
      const line = Math.floor(i / per);
      const inLine = Math.min(per, count - line * per);
      return {
        x: ((i % per) + 0.5) / inLine,
        y: rows === 1 ? 0.48 : line ? 0.73 : 0.28,
        r,
      };
    });
  }
  // Orbits: the centre is in the corner, so eight paths have the whole diagonal.
  const r = radii(sizes.slice(1), 0.105, 5.5);
  const centre = { x: 0.03, y: 0.97, r: 0.2 };
  const gap = Math.max(
    0.012,
    (1.2 - centre.r - sum(r.map((v) => 1.45 * v))) / count,
  );
  let reach = centre.r + gap;
  const paths = r.map((v) => {
    const at = reach + v * 0.72;
    reach = at + v * 0.72 + gap;
    return at;
  });
  const next = random(count * 97 + 11);
  let best: { score: number; spots: Spot[] } = { score: -1, spots: [] };
  for (let n = 0; n < 60_000; n++) {
    const spots = paths.map((p, i) => {
      const a = (0.06 + next() * 0.88) * (Math.PI / 2);
      return {
        x: centre.x + p * Math.cos(a),
        y: centre.y - p * Math.sin(a),
        r: r[i] ?? 0,
      };
    });
    const outside = spots.some(
      (s) =>
        s.x + Math.max(s.r * 1.3, 0.075) > 0.985 ||
        s.x - Math.max(s.r, 0.075) < 0.015 ||
        s.y - s.r < 0.02 ||
        s.y + s.r + nameRoom > 0.985,
    );
    if (outside) continue;
    let score = 1;
    for (const [i, a] of spots.entries())
      for (const b of spots.slice(i + 1)) {
        const wide =
          Math.abs(a.x - b.x) -
          Math.max(a.r * 1.3, 0.08) -
          Math.max(b.r * 1.3, 0.08);
        const [up, low] = a.y < b.y ? [a, b] : [b, a];
        const tall = low.y - low.r - (up.y + up.r + nameRoom);
        score = Math.min(score, Math.max(wide, tall));
      }
    if (score > best.score) best = { score, spots };
  }
  if (best.score < 0) throw Error("The parts do not fit on the page");
  return [centre, ...best.spots];
}

type Placed = Spot & { part: number };
// Every ball stays visible, so a child can count them. The kinds are mixed, as in a real nucleus.
export function clusters(d: Diagram) {
  const relative = radii(
    d.parts.map((p) => p.size),
    1,
    2.6,
  );
  const step = 1.94;
  const lattice: { x: number; y: number; far: number }[] = [];
  for (let row = -5; row <= 5; row++)
    for (let col = -5; col <= 5; col++) {
      // A small shift removes ties, so small groups are round and never a line.
      const x = (col + (row % 2 ? 0.5 : 0)) * step;
      const y = row * step * 0.866;
      lattice.push({ x, y, far: Math.hypot(x - 0.31, y - 0.52) });
    }
  lattice.sort((a, b) => a.far - b.far);
  const groups = d.groups.map((g) => {
    const total = sum(g.counts);
    const left = [...g.counts];
    const balls = lattice.slice(0, total).map((at, n) => {
      // Take the kind that is most behind its share.
      const behind = left.map(
        (_, i) =>
          ((n + 1) * (g.counts[i] ?? 0)) / total -
          ((g.counts[i] ?? 0) - (left[i] ?? 0)),
      );
      let part = 0;
      for (const i of left.keys())
        if (left[i] && (!left[part] || (behind[i] ?? 0) > (behind[part] ?? 0)))
          part = i;
      left[part] = (left[part] ?? 0) - 1;
      return { x: at.x, y: at.y, r: relative[part] ?? 1, part };
    });
    const mid = (axis: "x" | "y") => {
      const low = Math.min(...balls.map((b) => b[axis] - b.r));
      const high = Math.max(...balls.map((b) => b[axis] + b.r));
      return { centre: (low + high) / 2, half: (high - low) / 2 };
    };
    return { word: g.word, balls, x: mid("x"), y: mid("y") };
  });
  const columns = groups.length === 1 ? 1 : 2;
  const rows = Math.ceil(groups.length / columns);
  const room = { x: 0.4 / columns, y: (rows === 1 ? 0.62 : 0.72) / 2 / rows };
  // The same part has the same size in every group.
  const unit = Math.min(
    0.09,
    ...groups.map((g) => Math.min(room.x / g.x.half, room.y / g.y.half)),
  );
  return groups.map((g, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, groups.length - row * columns);
    const x = ((i % columns) + 0.5) / inRow;
    const y = rows === 1 ? 0.47 : row ? 0.73 : 0.27;
    return {
      word: g.word,
      x,
      bottom: y + g.y.half * unit,
      balls: g.balls.map(
        (b): Placed => ({
          part: b.part,
          x: x + (b.x - g.x.centre) * unit,
          y: y + (b.y - g.y.centre) * unit,
          r: b.r * unit,
        }),
      ),
    };
  });
}

const size = 2048;
const px = (v: number) => Math.round(v * size);
async function place(piece: Piece, s: Spot, window: boolean, most = 1) {
  // Rings make a planet wide. Its height gives the true size of the ball.
  const tall = px(s.r * 2);
  const wide = window ? tall : Math.round((tall * piece.width) / piece.height);
  // A long thing gets more room, but never leaves its own column.
  const scale = Math.min(
    !window && wide > tall * 1.9 ? 1.25 : 1,
    px(most) / wide,
  );
  const width = Math.round(wide * scale);
  const height = Math.round(tall * scale);
  const image = await sharp(piece.image)
    .resize(width, height, { fit: "fill" })
    .toBuffer();
  const left = px(s.x) - Math.round(width / 2);
  const top = px(s.y) - Math.round(height / 2);
  // The centre of an orbit can go over the edge, so cut it to the page.
  const x = Math.max(0, -left);
  const y = Math.max(0, -top);
  const input = await sharp(image)
    .extract({
      left: x,
      top: y,
      width: Math.min(width - x, size - Math.max(0, left)),
      height: Math.min(height - y, size - Math.max(0, top)),
    })
    .toBuffer();
  return { input, left: Math.max(0, left), top: Math.max(0, top) };
}
// The finished square picture, and one exact name for each part.
export async function compose(
  d: Diagram,
  art: { parts: Uint8Array; backdrop: Uint8Array; order: number[] },
  line: string,
) {
  const pieces = await cut(art.parts);
  const piece = (part: number) => {
    const found = pieces[art.order[part] ?? -1];
    if (!found) throw Error("Missing part");
    return found;
  };
  const under: string[] = [];
  const over: string[] = [];
  let placed: Placed[];
  let labels: Anchor[];
  if (d.kind === "count") {
    const groups = clusters(d);
    placed = groups.flatMap((g) => g.balls);
    const widest = [...groups].sort((a, b) => b.balls.length - a.balls.length);
    labels = [
      ...groups.map((g) => ({
        word: g.word,
        x: g.x,
        y: Math.min(0.955, g.bottom + 0.012),
        under: true,
      })),
      ...d.parts.flatMap((p, part) => {
        // The name of the group already says it.
        if (groups.some((g) => g.word.toLowerCase() === p.word.toLowerCase()))
          return [];
        const balls = widest.flatMap((g) => {
          const same = g.balls.filter((b) => b.part === part);
          return same.length ? [same] : [];
        })[0];
        // The highest ball, so the line does not cross the group.
        const ball = balls?.reduce((a, b) => {
          if (Math.abs(a.y - b.y) > 0.001) return a.y < b.y ? a : b;
          return part % 2 === (a.x < b.x ? 0 : 1) ? a : b;
        });
        const group = widest.find((g) => ball && g.balls.includes(ball));
        if (!ball || !group) return [];
        const above = Math.min(...group.balls.map((b) => b.y - b.r));
        return [{ word: p.word, x: ball.x, y: ball.y, above }];
      }),
    ];
  } else {
    const spots = layout(d);
    placed = spots.map((s, part) => ({ ...s, part }));
    const [first] = spots;
    if (d.kind === "orbit" && first)
      for (const s of spots.slice(1))
        under.push(
          `<circle cx="${px(first.x)}" cy="${px(first.y)}" r="${px(Math.hypot(s.x - first.x, s.y - first.y))}" fill="none" stroke="${line}" stroke-opacity="0.45" stroke-width="4"/>`,
        );
    // Two things next to each other are a comparison and not a sequence.
    const sequence = d.kind === "row" && spots.length > 2;
    if (sequence)
      for (const [i, s] of spots.entries()) {
        const t = spots[i + 1];
        if (t?.y === s.y)
          under.push(
            `<path d="M ${px(s.x + s.r * 1.08)} ${px(s.y)} H ${px(t.x - t.r * 1.08)}" stroke="${line}" stroke-opacity="0.7" stroke-width="7" stroke-dasharray="4 20" stroke-linecap="round"/>`,
          );
      }
    if (d.kind === "zoom") {
      for (const s of spots)
        over.push(
          `<circle cx="${px(s.x)}" cy="${px(s.y)}" r="${px(s.r)}" fill="none" stroke="${line}" stroke-width="9"/>`,
        );
      for (const [i, s] of spots.entries()) {
        const t = spots[i + 1];
        const p = d.parts[i]?.placeInNext;
        if (!t || !p) continue;
        const mark = {
          x: t.x + p.x * t.r * 0.9,
          y: t.y + p.y * t.r * 0.9,
          r: 0.013,
        };
        const a = Math.atan2(s.y - mark.y, s.x - mark.x) + Math.PI / 2;
        for (const side of [1, -1])
          over.push(
            `<path d="M ${px(mark.x + side * mark.r * Math.cos(a))} ${px(mark.y + side * mark.r * Math.sin(a))} L ${px(s.x + side * s.r * Math.cos(a))} ${px(s.y + side * s.r * Math.sin(a))}" stroke="${line}" stroke-width="5" stroke-opacity="0.9"/>`,
          );
        over.push(
          `<circle cx="${px(mark.x)}" cy="${px(mark.y)}" r="${px(mark.r)}" fill="none" stroke="${line}" stroke-width="7"/>`,
        );
      }
    } else
      for (const [i, s] of spots.entries())
        if (d.parts[i]?.glows)
          under.push(
            `<circle cx="${px(s.x)}" cy="${px(s.y)}" r="${px(s.r * 1.55)}" fill="url(#g)"/>`,
          );
    labels = spots.map((s, i) => {
      const word = d.parts[i]?.word ?? "";
      const n = d.kind === "orbit" ? i : sequence ? i + 1 : 0;
      return {
        word: n ? `${n} ${word}` : word,
        x: s.x,
        y: Math.min(0.955, s.y + s.r + 0.008),
        under: true,
      };
    });
    if (d.kind === "orbit" && labels[0])
      labels[0] = { ...labels[0], x: 0.085, y: 0.9 };
  }
  const svg = (body: string) =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g"><stop offset="0.55" stop-color="#ffd76a" stop-opacity="0.75"/><stop offset="1" stop-color="#ffb52e" stop-opacity="0"/></radialGradient></defs>${body}</svg>`,
    );
  const column = Math.ceil(d.parts.length / (d.parts.length > 4 ? 2 : 1));
  const most = d.kind === "row" ? 0.92 / column : 1.25;
  const parts = await Promise.all(
    placed.map((s) => place(piece(s.part), s, d.kind === "zoom", most)),
  );
  const bytes = await sharp(art.backdrop)
    .resize(size, size, { fit: "cover" })
    .composite([
      { input: svg(under.join("")) },
      ...parts,
      { input: svg(over.join("")) },
    ])
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return { bytes: new Uint8Array(bytes), labels, side: size };
}
