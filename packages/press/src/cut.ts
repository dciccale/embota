import sharp from "sharp";

// Painted parts stand on flat magenta. Nothing in nature has this colour, so code can cut them out.
export const key = "#FF00FF";
export type Piece = {
  image: Uint8Array;
  width: number;
  height: number;
};
// Every separate thing on the sheet, in reading order.
export async function cut(bytes: Uint8Array): Promise<Piece[]> {
  const { data, info } = await sharp(bytes)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const at = (i: number) => data[i] ?? 0;
  const solid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = at(i * 4),
      g = at(i * 4 + 1),
      b = at(i * 4 + 2);
    // Magenta has much more red and blue than green.
    solid[i] = Math.min(r, b) - g > 70 && Math.abs(r - b) < 90 ? 0 : 1;
  }
  const seen = new Uint8Array(W * H);
  const found: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    pixels: number[];
  }[] = [];
  for (let start = 0; start < W * H; start++) {
    if (!solid[start] || seen[start]) continue;
    const pixels = [start];
    seen[start] = 1;
    let x0 = W,
      y0 = H,
      x1 = 0,
      y1 = 0;
    for (let n = 0; n < pixels.length; n++) {
      const p = pixels[n] ?? 0;
      const x = p % W;
      const y = (p - x) / W;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W])
        if (q >= 0 && q < W * H && solid[q] && !seen[q]) {
          seen[q] = 1;
          pixels.push(q);
        }
    }
    // Smaller spots are dirt.
    if (pixels.length > W * H * 0.0012) found.push({ x0, y0, x1, y1, pixels });
  }
  const row = H / 6;
  found.sort(
    (a, b) => Math.round(a.y0 / row) - Math.round(b.y0 / row) || a.x0 - b.x0,
  );
  return Promise.all(
    found.map(async ({ x0, y0, x1, y1, pixels }) => {
      const width = x1 - x0 + 1;
      const height = y1 - y0 + 1;
      const mask = Buffer.alloc(width * height);
      for (const p of pixels)
        mask[(Math.floor(p / W) - y0) * width + (p % W) - x0] = 255;
      const soft = await sharp(mask, { raw: { width, height, channels: 1 } })
        .blur(2.2)
        .raw()
        .toBuffer({ resolveWithObject: true });
      const rgba = Buffer.alloc(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const from = ((Math.floor(i / width) + y0) * W + (i % width) + x0) * 4;
        const r = at(from),
          g = at(from + 1),
          b = at(from + 2);
        // Pull the edge in to lose the magenta line.
        const shade = soft.data[i * soft.info.channels] ?? 0;
        const alpha = Math.min(255, Math.max(0, shade * 2.6 - 330));
        const tint = alpha < 255 ? Math.max(0, Math.min(r, b) - g) : 0;
        rgba.set([r - tint, g, b - tint, alpha], i * 4);
      }
      const image = await sharp(rgba, { raw: { width, height, channels: 4 } })
        .png()
        .toBuffer();
      return { image: new Uint8Array(image), width, height };
    }),
  );
}
