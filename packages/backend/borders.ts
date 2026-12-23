const width = 200,
  height = 150,
  strip = 8;
// Real scenes vary by at least 16 in both side strips. Empty bands vary by less than 2.
const flat = 5;

// Find a picture that the model painted inside a wider, empty canvas.
export async function hasSideBands(art: Uint8Array) {
  // Load the native library here so that a load error cannot stop generation.
  const { default: sharp } = await import("sharp");
  const pixels = await sharp(art)
    .flatten({ background: "#ffffff" })
    .resize(width, height, { fit: "fill" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer();
  function varies(from: number, to: number) {
    return [0, 1, 2].some((channel) => {
      let sum = 0;
      let squares = 0;
      for (let y = 1; y < height - 1; y++)
        for (let x = from; x < to; x++) {
          const value = pixels[(y * width + x) * 3 + channel] ?? 0;
          sum += value;
          squares += value * value;
        }
      const count = (height - 2) * (to - from);
      return (
        Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2)) > flat
      );
    });
  }
  return (
    !varies(1, strip) &&
    !varies(width - strip, width - 1) &&
    varies(width * 0.4, width * 0.6)
  );
}
