import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import { nunito } from "./font";
import { type Brief, geometry, type Page } from "./index";

type Art = Uint8Array | (() => Promise<Uint8Array>);
export type BookRenderSpec = {
  title: string;
  author?: string;
  aspectRatio: Brief["aspectRatio"];
  bleed?: number;
  cover?: Art;
  coverText?: string;
  pages: { art: Art; page?: Page }[];
  backCover?: Art;
};
export const trims = {
  landscape: [792, 612],
  square: [612, 612],
  portrait: [595.28, 841.89],
} as const;
const ink = rgb(0.13, 0.15, 0.25),
  paper = rgb(1, 0.995, 0.96);

function wrap(
  text: string,
  font: PDFFont,
  width: number,
  size: number,
  split: boolean,
) {
  const fits = (value: string) => font.widthOfTextAtSize(value, size) <= width;
  const result: string[] = [];
  for (const paragraph of text.split("\n")) {
    let row = "";
    for (const word of paragraph.split(/\s+/)) {
      const candidate = row ? row + " " + word : word;
      if (!row || fits(candidate)) row = candidate;
      else {
        result.push(row);
        row = word;
      }
      if (split && !fits(row)) {
        let part = "";
        for (const letter of row) {
          if (part && !fits(part + letter)) {
            result.push(part);
            part = "";
          }
          part += letter;
        }
        row = part;
      }
    }
    result.push(row);
  }
  return result;
}
// Prefer the author's words and line breaks. Then split long words, then reflow the lines.
function fitText(
  text: string,
  font: PDFFont,
  { w, h }: { w: number; h: number },
  base: number,
) {
  const max = w * 0.81;
  for (const [value, split] of [
    [text, false],
    [text, true],
    [text.replace(/\s+/g, " "), true],
  ] as const) {
    let size = base;
    let lines = wrap(value, font, max, size, split);
    const wide = () => lines.some((l) => font.widthOfTextAtSize(l, size) > max);
    while (size > 7 && (lines.length * size * 1.25 > h * 0.25 || wide())) {
      size -= 0.5;
      lines = wrap(value, font, max, size, split);
    }
    const width =
      Math.max(...lines.map((l) => font.widthOfTextAtSize(l, size))) +
      size * 1.6;
    const height = (lines.length * 1.22 + 0.85) * size;
    if (width <= w * 0.96 && height <= h * 0.4)
      return { lines, size, width, height };
  }
  throw new Error("Shorten the caption to fit its panel.");
}
function caption(
  sheet: PDFPage,
  font: PDFFont,
  text: string,
  box: { x: number; y: number; w: number; h: number },
  position: "left" | "center" | "right" | null,
  title = false,
) {
  if (!text.trim()) return;
  const { x, y, w, h } = box;
  const { lines, size, width, height } = fitText(
    text,
    font,
    box,
    title ? Math.min(w * 0.08, 48) : Math.min(w * 0.08, h * 0.055, 26),
  );
  const left =
    x +
    (w - width) *
      (position === "left" ? 0.14 : position === "right" ? 0.86 : 0.5);
  const top = y - h * 0.05,
    r = Math.min(height * 0.38, 24);
  const tail =
    position === "left"
      ? width * 0.3
      : position === "right"
        ? width * 0.7
        : width * 0.5;
  const path = `M ${r} 0 H ${width - r} Q ${width} 0 ${width} ${r} V ${height - r} Q ${width} ${height} ${width - r} ${height}
 ${position ? `H ${tail + size * 0.45} L ${tail - size * 0.22} ${height + size * 0.77} L ${tail - size * 0.4} ${height}` : ""}
 H ${r} Q 0 ${height} 0 ${height - r} V ${r} Q 0 0 ${r} 0 Z`;
  sheet.drawSvgPath(path.replace(/\s+/g, " "), {
    x: left,
    y: top,
    color: paper,
    borderColor: ink,
    borderWidth: Math.min(size * 0.085, 2.4),
  });
  lines.forEach((l, i) => {
    sheet.drawText(l, {
      font,
      size,
      color: ink,
      x: left + (width - font.widthOfTextAtSize(l, size)) / 2,
      y: top - size * (1.31 + 1.22 * i),
    });
  });
}
export async function renderBookPdf(spec: BookRenderSpec) {
  if (!spec.pages.length) throw new Error("No interior pages");
  const doc = await PDFDocument.create();
  doc.setTitle(spec.title);
  doc.setAuthor(spec.author ?? "Embota");
  doc.setCreator("Embota");
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(nunito, { subset: true });
  const [w, h] = trims[spec.aspectRatio],
    b = spec.bleed ?? 0;
  async function add(art: Art, page?: Page, title?: string) {
    const bytes = typeof art === "function" ? await art() : art;
    const image =
      bytes[0] === 255 ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    const sheet = doc.addPage([w + 2 * b, h + 2 * b]);
    sheet.setTrimBox(b, b, w, h);
    sheet.drawImage(image, { width: w + 2 * b, height: h + 2 * b });
    // Flush each image before decoding the next large PNG.
    await image.embed();
    if (title)
      caption(sheet, font, title, { x: b, y: b + h, w, h }, null, true);
    if (page)
      page.vignettes.forEach((v, i) => {
        const panel = geometry(page.layout, i);
        caption(
          sheet,
          font,
          v.bubbleText,
          {
            x: b + w * panel.x,
            y: b + h * (1 - panel.y),
            w: w * panel.w,
            h: h * panel.h,
          },
          v.speaker ? (v.bubblePosition ?? "center") : null,
        );
      });
  }
  if (spec.cover) await add(spec.cover, undefined, spec.coverText);
  for (const p of spec.pages) await add(p.art, p.page);
  if (spec.backCover) await add(spec.backCover);
  return doc.save();
}
