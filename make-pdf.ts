import { readdirSync } from "node:fs";
import { join } from "node:path";

const ASSETS_DIR = "output/assets";
const OUTPUT_PDF = "output/story.pdf";

async function getPngFiles(): Promise<string[]> {
  const files = readdirSync(ASSETS_DIR)
    .filter((f) => f.endsWith(".png") && f.startsWith("page-"))
    .sort((a, b) => {
      // Extract page numbers and sort numerically
      const numA = parseInt(a.match(/page-(\d+)/)?.[1] || "0", 10);
      const numB = parseInt(b.match(/page-(\d+)/)?.[1] || "0", 10);
      return numA - numB;
    })
    .map((f) => join(ASSETS_DIR, f));

  return files;
}

async function createPdfFromImages(imagePaths: string[]): Promise<void> {
  if (imagePaths.length === 0) {
    console.error("No PNG images found in", ASSETS_DIR);
    process.exit(1);
  }

  console.log(`Found ${imagePaths.length} images to merge:`);
  imagePaths.forEach((p, i) => console.log(`  ${i + 1}. ${p}`));

  // Use ImageMagick's convert command to create PDF
  const args = [...imagePaths, OUTPUT_PDF];

  console.log("\nCreating PDF...");

  const proc = Bun.spawn(["convert", ...args], {
    stdout: "inherit",
    stderr: "inherit",
  });

  const exitCode = await proc.exited;

  if (exitCode === 0) {
    console.log(`\n✓ PDF created successfully: ${OUTPUT_PDF}`);
  } else {
    console.error(`\n✗ Failed to create PDF (exit code: ${exitCode})`);
    console.error("\nMake sure ImageMagick is installed:");
    console.error("  brew install imagemagick");
    process.exit(1);
  }
}

async function main() {
  const pngFiles = await getPngFiles();
  await createPdfFromImages(pngFiles);
}

await main();

