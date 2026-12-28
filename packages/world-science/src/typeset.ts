import { nunitoText, nunitoTitle } from "@embota/press/book-fonts";
import {
  type Art,
  addArt,
  createBook,
  embedFont,
  sheetFrame,
  wrap,
} from "@embota/press/pdf";
import { type PDFFont, type PDFPage, rgb } from "pdf-lib";
import {
  type Anchor,
  addressOf,
  captionsFor,
  dark,
  needsScaleNote,
  pageColors,
  pageSize,
  pale,
  pill,
  placeNames,
  type Rgb,
  smallestText,
  textSizeFor,
  thingsFor,
} from "./layout";
import type { Plan } from "./studio";

const { width: W, height: H, margin: M } = pageSize;
// The picture is a full-width square. The text has the rest.
const band = H - W;
const color = (c: Rgb) => rgb(c[0], c[1], c[2]);
// The font has no small numbers, for example in a formula. Print the normal ones.
function printer(font: PDFFont) {
  const known = new Set(font.getCharacterSet());
  const has = (c: string) => c === "\n" || known.has(c.codePointAt(0) ?? 0);
  return (text: string) =>
    [...text.normalize("NFC")]
      .flatMap((c) => (has(c) ? [c] : [...c.normalize("NFKC")].filter(has)))
      .join("");
}
const rows = (text: string, font: PDFFont, size: number, width: number) =>
  wrap(text, font, width, size, true);
type Line = {
  font: PDFFont;
  size: number;
  x: number;
  y: number;
  width: number;
  ink: Rgb;
  lead?: number;
};
function write(page: PDFPage, text: string, o: Line) {
  const lead = o.size * (o.lead ?? 1.36);
  let y = o.y;
  for (const row of rows(text, o.font, o.size, o.width)) {
    y -= lead;
    page.drawText(row, {
      x: o.x,
      y: y + lead * 0.24,
      size: o.size,
      font: o.font,
      color: color(o.ink),
    });
  }
  return y;
}
function drawNames(page: PDFPage, all: Anchor[], font: PDFFont, accent: Rgb) {
  const { lines, under } = placeNames(all, (word) =>
    font.widthOfTextAtSize(word, pill.size),
  );
  for (const { a, left, top, width } of lines) {
    const below = a.y * W > top + pill.height / 2;
    const start = {
      x: Math.min(Math.max(a.x * W, left + 10), left + width - 10),
      y: H - (below ? top + pill.height : top),
    };
    const end = { x: a.x * W, y: H - a.y * W };
    page.drawLine({ start, end, thickness: 3.6, color: color(pale) });
    page.drawLine({ start, end, thickness: 1.5, color: color(dark) });
    page.drawCircle({
      ...end,
      size: 4.6,
      color: color(accent),
      borderColor: color(pale),
      borderWidth: 1.8,
    });
  }
  const r = pill.height / 2;
  for (const { a, left, top, width } of [...under, ...lines]) {
    page.drawSvgPath(
      `M ${r} 0 H ${width - r} A ${r} ${r} 0 0 1 ${width - r} ${pill.height} H ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`,
      {
        x: left,
        y: H - top,
        color: color(pale),
        borderColor: color(dark),
        borderWidth: 1.3,
      },
    );
    page.drawText(a.word, {
      x: left + 11,
      y: H - top - 16.6,
      size: pill.size,
      font,
      color: color(dark),
    });
  }
}
export type PageArt = { art: Art; labels: Anchor[] };
export async function typeset(
  { order, book, look, dossier }: Plan,
  cover: Art,
  art: PageArt[],
) {
  if (art.length !== book.spreads.length) throw Error("Missing pages");
  const { doc } = await createBook({ title: book.title });
  const body = await embedFont(doc, nunitoText);
  const head = await embedFont(doc, nunitoTitle);
  const p = printer(body);
  const t = captionsFor(order.language);
  const { paper, ink, accent, chosen } = pageColors(look);
  const width = W - 2 * M;
  function sheet() {
    const page = doc.addPage([W, H]);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: W,
      height: H,
      color: color(paper),
    });
    return page;
  }
  await addArt(doc, cover, sheetFrame("portrait"));
  for (const [i, spread] of book.spreads.entries()) {
    const page = sheet();
    const picture = art[i];
    if (!picture) throw Error("Missing page");
    const bytes =
      typeof picture.art === "function" ? await picture.art() : picture.art;
    const image =
      bytes[0] === 255 ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    page.drawImage(image, { x: 0, y: band, width: W, height: W });
    // Flush each image before decoding the next one.
    await image.embed();
    const names = picture.labels.map((l) => ({ ...l, word: p(l.word) }));
    drawNames(page, names, head, chosen);
    // A page must not let a child believe that the sizes are exact.
    if (needsScaleNote(spread)) {
      const size = 9;
      const long = body.widthOfTextAtSize(t.scale, size);
      page.drawRectangle({
        x: W - long - 20,
        y: H - 20,
        width: long + 20,
        height: 20,
        color: color(paper),
        opacity: 0.85,
      });
      page.drawText(t.scale, {
        x: W - 10 - long,
        y: H - 14,
        size,
        font: body,
        color: color(ink),
      });
    }
    const heading = p(spread.heading);
    const text = p(spread.body);
    const aside = p(spread.aside ?? "");
    const small = 0.82;
    const need = (z: number) =>
      rows(heading, head, z * 1.5, width).length * z * 1.5 * 1.2 +
      rows(text, body, z, width).length * z * 1.36 +
      (aside
        ? rows(aside, head, z * small, width - 24).length * z * small * 1.3 +
          z * 1.6
        : 0);
    let size = textSizeFor(order.age);
    while (need(size) > band - 46 && size > smallestText) size -= 0.5;
    let y = write(page, heading, {
      font: head,
      size: size * 1.5,
      x: M,
      y: band - 14,
      width,
      ink: accent,
      lead: 1.2,
    });
    y = write(page, text, { font: body, size, x: M, y: y - 3, width, ink });
    if (aside) {
      const z = size * small;
      const high = rows(aside, head, z, width - 24).length * z * 1.3;
      y -= z * 0.9;
      page.drawRectangle({
        x: M,
        y: y - high - 1,
        width: 4,
        height: high,
        color: color(accent),
      });
      write(page, aside, {
        font: head,
        size: z,
        x: M + 16,
        y,
        width: width - 24,
        ink: accent,
        lead: 1.3,
      });
    }
    const number = String(i + 1);
    page.drawText(number, {
      x: W - M - head.widthOfTextAtSize(number, 11) + 14,
      y: 14,
      size: 11,
      font: head,
      color: color(accent),
    });
  }
  // The last page: something to do, the new words and the sources.
  const back = sheet();
  const { tryIt, words } = book;
  const used = new Set([
    ...book.spreads.flatMap((s) => s.factIds),
    ...tryIt.factIds,
  ]);
  const sources = [
    ...new Set(
      dossier.facts
        .filter((f) => used.has(f.id))
        .flatMap((f) => f.sourceUrls)
        .map(addressOf)
        .filter((address) => !!address),
    ),
  ].slice(0, 9);
  const things = thingsFor(tryIt.need);
  const title = p(tryIt.title);
  const needs = p(`${t.adult} ${t.need}: ${things.join(", ")}.`);
  const steps = tryIt.steps.map(p);
  const why = p(`${t.why} ${tryIt.why}`);
  const glossary = words.map((w) => p(`${w.word}: ${w.meaning}`));
  const sourceLead = 12.5;
  const tall = (text: string, font: PDFFont, size: number, w = width) =>
    rows(text, font, size, w).length * size * 1.36;
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const total = (z: number) =>
    tall(title, head, z * 1.8) +
    tall(needs, body, z) +
    sum(steps.map((s) => tall(s, body, z, width - 30) + 8)) +
    tall(why, head, z) +
    tall(t.words, head, z * 1.5) +
    sum(glossary.map((g) => tall(g, body, z) + 4)) +
    sources.length * sourceLead +
    170;
  // Use the largest text that leaves the page complete.
  let z = 19;
  while (total(z) > H && z > 8) z -= 0.5;
  let y = write(back, title, {
    font: head,
    size: z * 1.8,
    x: M,
    y: H - 34,
    width,
    ink: accent,
    lead: 1.2,
  });
  const plain = { font: body, size: z, x: M, width, ink };
  y = write(back, needs, { ...plain, y: y - 8 });
  for (const [i, s] of steps.entries()) {
    y -= 8;
    back.drawText(String(i + 1), {
      x: M,
      y: y - z * 1.06,
      size: z * 1.15,
      font: head,
      color: color(accent),
    });
    y = write(back, s, { ...plain, x: M + 30, y, width: width - 30 });
  }
  y = write(back, why, { ...plain, font: head, y: y - 12 });
  y = write(back, t.words, {
    ...plain,
    font: head,
    size: z * 1.5,
    y: y - 24,
    ink: accent,
  });
  for (const g of glossary) y = write(back, g, { ...plain, y: y - 4 });
  let low = 28 + sources.length * sourceLead;
  back.drawText(p(t.adults), {
    x: M,
    y: low + 4,
    size: 10.5,
    font: head,
    color: color(accent),
  });
  for (const s of sources) {
    low -= sourceLead;
    back.drawText(p(s), {
      x: M,
      y: low,
      size: 8.5,
      font: body,
      color: color(ink),
    });
  }
  return doc.save();
}
