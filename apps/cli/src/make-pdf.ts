import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  bibleSchema,
  briefSchema,
  storyboardSchema,
} from "@embota/world-stories";
import { renderBookPdf } from "@embota/world-stories/pdf";
import { ASSETS_DIR, art, bytes, path } from "./paths";
export function pageFiles(directory: string) {
  return readdirSync(directory)
    .filter((name) => /^page-\d+\.(png|jpg)$/.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => join(directory, name));
}
export async function pdf() {
  const files = pageFiles(ASSETS_DIR);
  const brief = existsSync(path("brief.json"))
    ? briefSchema.parse(await Bun.file(path("brief.json")).json())
    : null;
  const bible = brief
    ? bibleSchema.parse(await Bun.file(path("style.json")).json())
    : null;
  const pages =
    brief && bible
      ? storyboardSchema(bible, brief.targetPageCount).parse(
          await Bun.file(path("outline.json")).json(),
        ).pages
      : [];
  const cover =
    art("cover") ??
    (existsSync(path("cover.png")) ? path("cover.png") : undefined);
  if (
    brief &&
    (!cover ||
      pages.length !== files.length ||
      pages.some((p) => !art("page-" + p.pageNumber)))
  )
    throw Error("Complete the final render before exporting.");
  const back = art("back-cover");
  await Bun.write(
    path("story.pdf"),
    await renderBookPdf({
      title: bible?.coverSpec.title ?? "Embota",
      aspectRatio: brief?.aspectRatio ?? "landscape",
      bleed: process.argv.includes("--print") ? 9 : 0,
      cover: cover ? () => bytes(cover) : undefined,
      backCover: back ? () => bytes(back) : undefined,
      pages: files.map((file, i) => ({
        art: () => bytes(file),
        page: pages[i],
      })),
    }),
  );
}
if (import.meta.main) await pdf();
