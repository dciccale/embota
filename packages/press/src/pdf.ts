import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont } from "pdf-lib";
import { nunito } from "./font";
import type { AspectRatio } from "./index";

export type Art = Uint8Array | (() => Promise<Uint8Array>);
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
} satisfies Record<AspectRatio, number>;

const widths = new WeakMap<PDFFont, Map<string, number>>();
// Width scales linearly with font size, so shape each string once per document font.
export function textWidth(font: PDFFont, value: string, size: number) {
  let cache = widths.get(font);
  if (!cache) {
    cache = new Map();
    widths.set(font, cache);
  }
  let unit = cache.get(value);
  if (unit === undefined) {
    unit = font.widthOfTextAtSize(value, 1);
    cache.set(value, unit);
  }
  return unit * size;
}
export function wrap(
  text: string,
  font: PDFFont,
  width: number,
  size: number,
  split: boolean,
) {
  const fits = (value: string) => textWidth(font, value, size) <= width;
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
// Fill the sheet without stretching the art. The overflow is outside the page.
export function sheetFrame(aspectRatio: AspectRatio, b = 0) {
  const [w, h] = trims[aspectRatio];
  const sheetWidth = w + 2 * b,
    sheetHeight = h + 2 * b;
  const width = Math.max(sheetWidth, sheetHeight * shapes[aspectRatio]);
  const height = width / shapes[aspectRatio];
  const x = (sheetWidth - width) / 2,
    y = (sheetHeight - height) / 2;
  return {
    b,
    w,
    h,
    sheetWidth,
    sheetHeight,
    art: { x, y, width, height },
  };
}
export async function embedFont(doc: PDFDocument, font = nunito) {
  doc.registerFontkit(fontkit);
  return doc.embedFont(font, { subset: true });
}
export async function createBook({
  title,
  author = "Embota",
}: {
  title: string;
  author?: string;
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor(author);
  doc.setCreator("Embota");
  return { doc, font: await embedFont(doc) };
}
export async function addArt(
  doc: PDFDocument,
  source: Art,
  { b, w, h, sheetWidth, sheetHeight, art }: ReturnType<typeof sheetFrame>,
) {
  const bytes = typeof source === "function" ? await source() : source;
  const image =
    bytes[0] === 255 ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
  const sheet = doc.addPage([sheetWidth, sheetHeight]);
  sheet.setTrimBox(b, b, w, h);
  sheet.drawImage(image, art);
  // Flush each image before decoding the next large PNG.
  await image.embed();
  return sheet;
}
