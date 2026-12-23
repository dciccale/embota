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
  // Panels in lowCaptions show their caption at the bottom.
  pages: { art: Art; page?: Page; lowCaptions?: number[] }[];
  backCover?: Art;
};
// A4 for landscape and portrait, in points.
export const trims = {
  landscape: [841.89, 595.28],
  square: [612, 612],
  portrait: [595.28, 841.89],
} as const;
const shapes = {
  landscape: 4 / 3,
  square: 1,
  portrait: 3 / 4,
} satisfies Record<Brief["aspectRatio"], number>;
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
// Fill the sheet without stretching the art. The overflow is outside the page.
function frame(aspectRatio: Brief["aspectRatio"], b = 0) {
  const [w, h] = trims[aspectRatio];
  const sheetWidth = w + 2 * b,
    sheetHeight = h + 2 * b;
  const width = Math.max(sheetWidth, sheetHeight * shapes[aspectRatio]);
  const height = width / shapes[aspectRatio];
  const left = (sheetWidth - width) / 2,
    bottom = (sheetHeight - height) / 2;
  return {
    w,
    h,
    sheetWidth,
    sheetHeight,
    art: { x: left, y: bottom, width, height },
    // The part of a panel that stays visible after trimming.
    visible(page: Page, index: number): Box {
      const panel = geometry(page.layout, index);
      const x = Math.max(b, left + width * panel.x),
        y = Math.min(b + h, bottom + height * (1 - panel.y));
      return {
        x,
        y,
        w: Math.min(b + w, left + width * (panel.x + panel.w)) - x,
        h: y - Math.max(b, bottom + height * (1 - panel.y - panel.h)),
      };
    },
  };
}
async function embedFont(doc: PDFDocument) {
  doc.registerFontkit(fontkit);
  return doc.embedFont(nunito, { subset: true });
}
// The two places for each caption, in fractions of the art from its top left corner.
export async function captionAreas(
  page: Page,
  aspectRatio: Brief["aspectRatio"],
) {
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
  const doc = await PDFDocument.create();
  doc.setTitle(spec.title);
  doc.setAuthor(spec.author ?? "Embota");
  doc.setCreator("Embota");
  const font = await embedFont(doc);
  const b = spec.bleed ?? 0;
  const { w, h, sheetWidth, sheetHeight, art, visible } = frame(
    spec.aspectRatio,
    b,
  );
  async function add(
    source: Art,
    { page, low, title }: { page?: Page; low?: number[]; title?: string } = {},
  ) {
    const bytes = typeof source === "function" ? await source() : source;
    const image =
      bytes[0] === 255 ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
    const sheet = doc.addPage([sheetWidth, sheetHeight]);
    sheet.setTrimBox(b, b, w, h);
    sheet.drawImage(image, art);
    // Flush each image before decoding the next large PNG.
    await image.embed();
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
