import { readdirSync } from "node:fs";
import { join } from "node:path";
import { ASSETS_DIR, OUTPUT_DIR } from "./paths";

export function pageFiles(directory: string) {
  return readdirSync(directory)
    .filter((name) => /^page-\d+\.png$/.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => join(directory, name));
}

if (import.meta.main) {
  const pages = pageFiles(ASSETS_DIR);
  if (!pages.length) throw new Error(`No page images found in ${ASSETS_DIR}`);

  const command = Bun.which("magick") ?? Bun.which("convert");
  if (!command) throw new Error("Install ImageMagick to create a PDF.");

  const output = join(OUTPUT_DIR, "story.pdf");
  const proc = Bun.spawn([command, ...pages, output], {
    stdout: "inherit",
    stderr: "inherit",
  });
  const status = await proc.exited;
  if (status !== 0) throw new Error(`ImageMagick exited with code ${status}`);
  process.stdout.write(`Saved ${pages.length} pages to ${output}\n`);
}
