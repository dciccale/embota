import sharp from "sharp";

const size = 256;
// A painter sometimes leaves a border of paper around a scene. Cut it off.
// This costs nothing, and a new painting can have the same border.
export async function removeFrame(bytes: Uint8Array): Promise<Uint8Array> {
  const pixels = await sharp(bytes)
    .resize(size, size, { fit: "fill" })
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const color = (x: number, y: number) =>
    [0, 1, 2].map((c) => pixels[(y * size + x) * 3 + c] ?? 0);
  const far = (a: number[], b: number[]) =>
    Math.max(...a.map((v, c) => Math.abs(v - (b[c] ?? 0))));
  const last = size - 2;
  const corners = [color(1, 1), color(last, 1), color(1, last)];
  const paper = color(last, last);
  // A dark sky can have equal corners. Only light paper is a border.
  if (Math.min(...paper) < 170 || corners.some((c) => far(c, paper) > 24))
    return bytes;
  const lines = Array.from({ length: size }, (_, i) => i);
  const depth = (at: (line: number, i: number) => number[]) => {
    const inside = lines.findIndex(
      (line) =>
        lines.filter((i) => far(at(line, i), paper) < 24).length < size * 0.8,
    );
    return inside < 0 ? size : inside;
  };
  const sides = [
    depth((line, i) => color(i, line)),
    depth((line, i) => color(i, size - 1 - line)),
    depth((line, i) => color(line, i)),
    depth((line, i) => color(size - 1 - line, i)),
  ];
  // A border is on all four sides. A white background is much deeper.
  if (Math.min(...sides) < 3 || Math.max(...sides) > size * 0.16) return bytes;
  // The edge of a pencil border is not straight, so cut a little more.
  const cut = Math.max(...sides) / size + 0.02;
  const { width, height } = await sharp(bytes).metadata();
  const jpeg = bytes[0] === 255;
  const art = sharp(bytes)
    .extract({
      left: Math.round(width * cut),
      top: Math.round(height * cut),
      width: Math.round(width * (1 - 2 * cut)),
      height: Math.round(height * (1 - 2 * cut)),
    })
    .resize(width, height, { fit: "fill" });
  return new Uint8Array(
    await (jpeg
      ? art.jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
      : art.png()
    ).toBuffer(),
  );
}
