import type { AspectRatio } from "@embota/press";
import {
  type Art,
  addArt,
  createBook,
  embedFont,
  sheetFrame,
  wrap,
} from "@embota/press/pdf";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import { geometry, type Page } from "./index";

export type BookRenderSpec = {
  title: string;
  author?: string;
  aspectRatio: AspectRatio;
  bleed?: number;
  cover?: Art;
  coverText?: string;
  // Panels in lowCaptions show their caption at the bottom.
  pages: { art: Art; page?: Page; lowCaptions?: number[] }[];
  backCover?: Art;
};
const ink = rgb(0.13, 0.15, 0.25),
  paper = rgb(1, 0.995, 0.96);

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
type Box = { x: number; y: number; w: number; h: number };
// Find the caption's place. PDF coordinates start at the bottom, and box.y is the upper edge.
function place(
  font: PDFFont,
  text: string,
  { x, y, w, h }: Box,
  position: "left" | "center" | "right" | null,
  { title = false, low = false } = {},
) {
  const fitted = fitText(
    text,
    font,
    { w, h },
    title ? Math.min(w * 0.08, 48) : Math.min(w * 0.08, h * 0.055, 26),
  );
  const left =
    x +
    (w - fitted.width) *
      (position === "left" ? 0.14 : position === "right" ? 0.86 : 0.5);
  const top = low ? y - h * 0.95 + fitted.height : y - h * 0.05;
  return { ...fitted, left, top };
}
function caption(
  sheet: PDFPage,
  font: PDFFont,
  text: string,
  box: Box,
  position: "left" | "center" | "right" | null,
  options: { title?: boolean; low?: boolean } = {},
) {
  if (!text.trim()) return;
  const { lines, size, width, height, left, top } = place(
    font,
    text,
    box,
    position,
    options,
  );
  const r = Math.min(height * 0.38, 24);
  const tail =
    position === "left"
      ? width * 0.3
      : position === "right"
        ? width * 0.7
        : width * 0.5;
  // The tail points into the picture.
  const above =
    position && options.low
      ? `H ${tail - size * 0.4} L ${tail - size * 0.22} ${-size * 0.77} L ${tail + size * 0.45} 0`
      : "";
  const below =
    position && !options.low
      ? `H ${tail + size * 0.45} L ${tail - size * 0.22} ${height + size * 0.77} L ${tail - size * 0.4} ${height}`
      : "";
  const path = `M ${r} 0 ${above} H ${width - r} Q ${width} 0 ${width} ${r} V ${height - r} Q ${width} ${height} ${width - r} ${height}
 ${below}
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
const speakerSide = (v: Page["vignettes"][number]) =>
  v.speaker ? (v.bubblePosition ?? "center") : null;
// Add the part of a panel that stays visible after trimming.
function frame(aspectRatio: AspectRatio, b = 0) {
  const sheet = sheetFrame(aspectRatio, b);
  const { w, h, art } = sheet;
  return {
    ...sheet,
    visible(page: Page, index: number): Box {
      const panel = geometry(page.layout, index);
      const x = Math.max(b, art.x + art.width * panel.x),
        y = Math.min(b + h, art.y + art.height * (1 - panel.y));
      return {
        x,
        y,
        w: Math.min(b + w, art.x + art.width * (panel.x + panel.w)) - x,
        h: y - Math.max(b, art.y + art.height * (1 - panel.y - panel.h)),
      };
    },
  };
}
// The two places for each caption, in fractions of the art from its top left corner.
export async function captionAreas(page: Page, aspectRatio: AspectRatio) {
  const font = await embedFont(await PDFDocument.create());
  const { art, visible } = frame(aspectRatio);
  return page.vignettes.flatMap((v, panel) => {
    if (!v.bubbleText.trim()) return [];
    const area = (low: boolean): Box => {
      const { left, top, width, height } = place(
        font,
        v.bubbleText,
        visible(page, panel),
        speakerSide(v),
        { low },
      );
      return {
        x: (left - art.x) / art.width,
        y: 1 - (top - art.y) / art.height,
        w: width / art.width,
        h: height / art.height,
      };
    };
    return [{ panel, high: area(false), low: area(true) }];
  });
}
export async function renderBookPdf(spec: BookRenderSpec) {
  if (!spec.pages.length) throw new Error("No interior pages");
  const { doc, font } = await createBook(spec);
  const b = spec.bleed ?? 0;
  const layout = frame(spec.aspectRatio, b);
  const { w, h, visible } = layout;
  async function add(
    source: Art,
    { page, low, title }: { page?: Page; low?: number[]; title?: string } = {},
  ) {
    const sheet = await addArt(doc, source, layout);
    if (title)
      caption(sheet, font, title, { x: b, y: b + h, w, h }, null, {
        title: true,
      });
    if (page)
      page.vignettes.forEach((v, i) => {
        caption(sheet, font, v.bubbleText, visible(page, i), speakerSide(v), {
          low: low?.includes(i),
        });
      });
  }
  if (spec.cover) await add(spec.cover, { title: spec.coverText });
  for (const p of spec.pages)
    await add(p.art, { page: p.page, low: p.lowCaptions });
  if (spec.backCover) await add(spec.backCover);
  return doc.save();
}
