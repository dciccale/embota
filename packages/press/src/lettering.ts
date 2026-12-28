import fontkit from "@pdf-lib/fontkit";
import { nunitoTitle } from "./book-fonts";

let font: ReturnType<typeof fontkit.create> | undefined;
// Outlined words for an SVG. A server can have no fonts, so the letters are shapes.
export function letter(
  text: string,
  {
    x,
    y,
    size,
    anchor = "start",
  }: {
    x: number;
    y: number;
    size: number;
    anchor?: "start" | "middle" | "end";
  },
) {
  font ??= fontkit.create(Buffer.from(nunitoTitle, "base64"));
  const { glyphs, positions } = font.layout(text);
  let width = 0;
  const shapes = glyphs.map((glyph, i) => {
    const shape = `<path transform="translate(${width} 0)" d="${glyph.path.toSVG()}"/>`;
    width += positions[i]?.xAdvance ?? 0;
    return shape;
  });
  const scale = size / font.unitsPerEm;
  const start = { start: 0, middle: 0.5, end: 1 }[anchor] * width * scale;
  return `<g transform="translate(${x - start} ${y}) scale(${scale} ${-scale})" fill="#fff" stroke="#000" stroke-width="${7 / scale}" paint-order="stroke" stroke-linejoin="round">${shapes.join("")}</g>`;
}
