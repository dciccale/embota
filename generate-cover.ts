import { openai } from "@ai-sdk/openai";
import { experimental_generateImage } from "ai";
import { Buffer } from "node:buffer";
import { join } from "node:path";

const OUTPUT_DIR = "output";
const imageModel = openai.image("gpt-image-1");

// Load existing data
const outline = await Bun.file(join(OUTPUT_DIR, "outline.json")).json();
const style = await Bun.file(join(OUTPUT_DIR, "style.json")).json();

console.log(`Generating cover for: "${outline.title}"`);

const coverPrompt = `Children's picture book COVER illustration for ages ${
  outline.ageGroup
}.
This is the FRONT COVER of the book titled "${outline.title}".

Art style: ${style.artStyle}.
Mood: ${style.moodDescriptors.join(", ")}.
Color palette: ${style.palette.join(", ")}.

COVER REQUIREMENTS:
- Create a captivating, eye-catching book cover illustration
- Feature the main character(s) prominently in an inviting, dynamic pose
- Include visual elements that hint at the story's adventure and theme
- IMPORTANT: Include the title "${
  outline.title
}" at the top of the cover in a fun, child-friendly font style that matches the art style
- MAKE NO MISTAKES IN THE TEXT OF THE TITLE.
- The composition should draw children in and make them want to read the story

Story synopsis: ${outline.synopsis}

Character designs: ${style.characterDesign.protagonists
  .map(
    (c: { name: string; description: string }) => `${c.name}: ${c.description}`
  )
  .join("; ")}.
World details: ${style.worldDetails}.
Rendering notes: ${style.renderingNotes}.

Style: Clean lines, symmetrical faces, professional children's book cover illustration.
Avoid: Distorted faces, asymmetrical features, uncanny expressions.
Create a beautiful, inviting cover that captures the magic of this children's story.
The title text "${
  outline.title
}" must be clearly visible and readable at the top of the cover.`;

console.log("\nCover prompt:");
console.log(coverPrompt);
console.log("\n---\n");

await Bun.write(join(OUTPUT_DIR, "prompt-cover.txt"), coverPrompt);

console.log("Generating cover image...");

const imageResult = await experimental_generateImage({
  model: imageModel,
  prompt: coverPrompt,
  maxRetries: 1,
  providerOptions: {
    openai: {
      size: "1536x1024",
      background: "opaque",
      quality: "high",
    },
  },
});

if (!imageResult.images?.length) {
  throw new Error("Image generation failed for cover");
}

const [firstImage] = imageResult.images;
const imageData = firstImage as any;

const coverPath = join(OUTPUT_DIR, "cover.png");

if (imageData?.base64Data) {
  await Bun.write(coverPath, Buffer.from(imageData.base64Data, "base64"));
} else if (imageData?.uint8ArrayData) {
  await Bun.write(coverPath, imageData.uint8ArrayData);
} else if (imageData?.b64_json) {
  await Bun.write(coverPath, Buffer.from(imageData.b64_json, "base64"));
} else if (imageData?.data) {
  await Bun.write(coverPath, imageData.data);
} else if (imageData?.url) {
  const response = await fetch(imageData.url);
  const arrayBuffer = await response.arrayBuffer();
  await Bun.write(coverPath, arrayBuffer);
} else {
  throw new Error("No usable image data returned");
}

console.log(`\n✓ Cover saved to: ${coverPath}`);
