import type { Brief, Page } from "@embota/world-stories";
import { findFaces } from "@embota/world-stories/ai";
import { captionAreas } from "@embota/world-stories/pdf";

const harm = { none: 0, face: 1, eyes: 2 };
// Move a caption to the bottom of its panel when that hides less of the faces.
export async function avoidFaces(
  page: Page,
  aspectRatio: Brief["aspectRatio"],
  art: Uint8Array,
) {
  const areas = await captionAreas(page, aspectRatio);
  if (!areas.length) return { low: [], blocked: [], usage: null };
  // Load the native library here so that a load error cannot stop generation.
  const { default: sharp } = await import("sharp");
  const { width, height } = await sharp(art).metadata();
  const pieces = await Promise.all(
    areas
      .flatMap((a) => [a.high, a.low])
      .map(async ({ x, y, w, h }) => {
        const left = Math.max(0, Math.floor(x * width)),
          top = Math.max(0, Math.floor(y * height));
        return new Uint8Array(
          await sharp(art)
            .extract({
              left,
              top,
              width: Math.min(width - left, Math.ceil(w * width)),
              height: Math.min(height - top, Math.ceil(h * height)),
            })
            .flatten({ background: "#ffffff" })
            .resize({ width: 640, withoutEnlargement: true })
            .jpeg({ quality: 85 })
            .toBuffer(),
        );
      }),
  );
  const { value: faces, usage } = await findFaces(pieces);
  const places = areas.map(({ panel }, i) => ({
    panel,
    high: harm[faces[i * 2] ?? "none"],
    low: harm[faces[i * 2 + 1] ?? "none"],
  }));
  return {
    low: places.filter((p) => p.low < p.high).map((p) => p.panel),
    // Both places hide a character's eyes, so only a new picture can help.
    blocked: places
      .filter((p) => Math.min(p.high, p.low) === harm.eyes)
      .map((p) => p.panel),
    usage,
  };
}
