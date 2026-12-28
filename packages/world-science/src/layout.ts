import type { Spread } from "./plan";

// The page, for the PDF and for the browser. It loads no other library.
// The numbers are points of a portrait sheet.
export const pageSize = { width: 595.28, height: 841.89, margin: 40 } as const;
const W = pageSize.width;
// The largest size of the body text. A long page uses a smaller one.
export const textSizeFor = (age: number) =>
  age <= 5 ? 22 : age <= 8 ? 19 : 14;
export const smallestText = 10;
// A printed name. x and y go from 0 to 1 and are the point that it names.
export type Anchor = {
  word: string;
  x: number;
  y: number;
  under?: boolean;
  // The name goes in a row above the picture part, at this height.
  above?: number;
};
// Each number goes from 0 to 1.
export type Rgb = readonly [number, number, number];
const hex = (h: string): Rgb => [
  Number.parseInt(h.slice(1, 3), 16) / 255,
  Number.parseInt(h.slice(3, 5), 16) / 255,
  Number.parseInt(h.slice(5, 7), 16) / 255,
];
function light(c: Rgb) {
  const linear = (v: number) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
}
function contrast(a: Rgb, b: Rgb) {
  const x = light(a),
    y = light(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export const dark: Rgb = [0.09, 0.11, 0.2];
export const pale: Rgb = [1, 0.99, 0.96];
// The art director chooses two colours. The text must always be easy to read.
export function pageColors(look: { paper: string; accent: string }) {
  const paper = hex(look.paper);
  const ink = contrast(paper, dark) > contrast(paper, pale) ? dark : pale;
  const chosen = hex(look.accent);
  const accent = contrast(chosen, paper) >= 4.5 ? chosen : ink;
  return { paper, ink, accent, chosen };
}
const captions = {
  es: {
    words: "Palabras nuevas",
    need: "Necesitas",
    adults: "Para las personas adultas: de dónde salen los datos",
    why: "¿Qué ha pasado?",
    adult: "Hazlo con una persona adulta.",
    scale: "Los tamaños y las distancias no están a escala.",
  },
  en: {
    words: "New words",
    need: "You need",
    adults: "For grown-ups: where the facts come from",
    why: "What happened?",
    adult: "Do this with a grown-up.",
    scale: "Sizes and distances are not to scale.",
  },
};
export const captionsFor = (language: string) =>
  language.startsWith("es") ? captions.es : captions.en;
// A page must not let a child believe that the sizes are exact.
export const needsScaleNote = ({
  diagram,
  enlarged,
}: Pick<Spread, "diagram" | "enlarged">) =>
  diagram ? diagram.kind !== "row" : enlarged;
// The line on the page already starts with the adult.
export const thingsFor = (need: string[]) =>
  need
    .map((n) => n.charAt(0).toLowerCase() + n.slice(1).replace(/\.$/, ""))
    .filter((n) => !/^(an? |una? )?(persona )?adult[oa]?$/.test(n));
// Names go to the sides of the picture, with a line to the part.
export const pill = { size: 13, height: 24, edge: 14 };
type Box = { left: number; top: number; width: number };
export function placeNames(all: Anchor[], widthOf: (word: string) => number) {
  const wide = (a: Anchor) => widthOf(a.word) + 22;
  const under = all
    .filter((a) => a.under)
    .map((a) => ({
      a,
      width: wide(a),
      left: Math.min(W - 8 - wide(a), Math.max(8, a.x * W - wide(a) / 2)),
      top: a.y * W,
    }));
  const row = all
    .filter((a) => a.above !== undefined)
    .sort((a, b) => a.x - b.x);
  const long = row.reduce((n, a) => n + wide(a) + 8, -8);
  const middle = row.reduce((n, a) => n + (a.x * W) / row.length, 0);
  let next = Math.min(W - 8 - long, Math.max(8, middle - long / 2));
  const over = row.map((a) => {
    const left = next;
    next += wide(a) + 8;
    const top = Math.max(24, (a.above ?? 0) * W - pill.height - 16);
    return { a, width: wide(a), left, top };
  });
  const list = all
    .filter((a) => !a.under && a.above === undefined)
    .sort((a, b) => a.y - b.y);
  const covers = (box: Box, x: number, y: number) =>
    x > box.left - 8 &&
    x < box.left + box.width + 8 &&
    y > box.top - 8 &&
    y < box.top + pill.height + 8;
  const overlap = (a: Box, b: Box) =>
    a.left < b.left + b.width + 4 &&
    b.left < a.left + a.width + 4 &&
    Math.abs(a.top - b.top) < pill.height + 4;
  // Try every choice of sides. A name must never cover a point, and short lines are easier to follow.
  let best = { cost: Number.POSITIVE_INFINITY, places: under };
  for (let mask = 0; mask < 2 ** list.length; mask++) {
    const free = [pill.edge, pill.edge];
    const places = list.map((a, i) => {
      const side = (mask >> i) & 1;
      const top = Math.min(
        W - pill.edge - pill.height,
        Math.max(free[side] ?? 0, a.y * W - pill.height * 1.6),
      );
      free[side] = top + pill.height + 8;
      const width = wide(a);
      return { a, top, width, left: side ? W - pill.edge - width : pill.edge };
    });
    let cost = 0;
    for (const p of places) {
      const end = p.left > pill.edge ? p.left : p.left + p.width;
      cost += Math.abs(p.a.x * W - end);
      for (const { a } of places) if (covers(p, a.x * W, a.y * W)) cost += 5000;
      for (const q of [...places, ...under])
        if (q !== p && overlap(p, q)) cost += 5000;
    }
    if (cost < best.cost) best = { cost, places };
  }
  return { lines: [...over, ...(list.length ? best.places : [])], under };
}
// The printed address of a source. Empty if it is not an address.
export function addressOf(source: string) {
  if (!URL.canParse(source)) return "";
  const { hostname, pathname } = new URL(source);
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Some addresses are not valid text. Print them as they are.
  }
  const address = `${hostname.replace(/^www\./, "")}${path}`.replace(/\/$/, "");
  return address.length > 100 ? `${address.slice(0, 99)}…` : address;
}
