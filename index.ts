import { openai } from "@ai-sdk/openai";
import { experimental_generateImage, generateObject, generateText } from "ai";
import { Buffer } from "node:buffer";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

type AgeBracket = 1 | 2 | 3 | 4 | 5 | 6;

const environmentSchema = z.object({
  OPENAI_API_KEY: z.string().min(1, "Missing OPENAI_API_KEY"),
});

environmentSchema.parse(process.env);

const OUTPUT_DIR = "output";
const ASSETS_DIR = join(OUTPUT_DIR, "assets");

function ensureDirectories() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  mkdirSync(ASSETS_DIR, { recursive: true });
}

ensureDirectories();

async function persistJson(filename: string, data: unknown) {
  const filePath = join(OUTPUT_DIR, filename);
  await Bun.write(filePath, JSON.stringify(data, null, 2));
  console.log(`Saved JSON to ${filePath}`);
}

async function persistText(filename: string, data: string) {
  const filePath = join(OUTPUT_DIR, filename);
  await Bun.write(filePath, data);
  console.log(`Saved text to ${filePath}`);
}

async function loadJson<T>(filename: string): Promise<T | null> {
  const filePath = join(OUTPUT_DIR, filename);
  if (!existsSync(filePath)) {
    return null;
  }
  const content = await Bun.file(filePath).text();
  return JSON.parse(content) as T;
}

async function loadText(filename: string): Promise<string | null> {
  const filePath = join(OUTPUT_DIR, filename);
  if (!existsSync(filePath)) {
    return null;
  }
  return await Bun.file(filePath).text();
}

function fileExists(filePath: string): boolean {
  return existsSync(filePath);
}

const storyCraftModel = openai("gpt-4.1");
const structureModel = openai("gpt-4.1"); // Complex nested schema needs a more capable model
const styleModel = openai("gpt-4.1-mini");
const imageModel = openai.image("gpt-image-1");

const vignetteSchema = z.object({
  vignetteId: z.string(),
  bubbleText: z.string(),
  narrationGoal: z.string(),
  imageryPrompt: z.string(),
});

const pageSchema = z.object({
  pageNumber: z.number().int().positive(),
  layout: z.enum([
    "single",
    "split-horizontal",
    "split-vertical",
    "three-panel",
    "grid-four",
  ]),
  vignettes: z.array(vignetteSchema).min(1).max(4),
});

const storyOutlineModelSchema = z.object({
  title: z.string(),
  ageGroup: z.number().int().min(1).max(6),
  synopsis: z.string(),
  pages: z.array(pageSchema),
  moral: z.string().optional(),
});

const storyOutlineSchema = storyOutlineModelSchema.extend({
  pages: z.array(pageSchema).min(8),
  moral: z.string(),
});

const styleSheetSchema = z.object({
  palette: z.array(z.string()).min(3),
  artStyle: z.string(),
  moodDescriptors: z.array(z.string()).min(2),
  characterDesign: z.object({
    protagonists: z.array(
      z.object({ name: z.string(), description: z.string() })
    ),
    supporting: z
      .array(z.object({ name: z.string(), description: z.string() }))
      .optional(),
    antagonists: z
      .array(z.object({ name: z.string(), description: z.string() }))
      .optional(),
  }),
  worldDetails: z.string(),
  renderingNotes: z.string(),
});

type StoryOutline = z.infer<typeof storyOutlineSchema>;
type StyleSheet = z.infer<typeof styleSheetSchema>;

async function createStoryNarration({
  prompt,
  age,
}: {
  prompt: string;
  age: AgeBracket;
}): Promise<string> {
  console.log("[1/4] Crafting narration with Aurora...");
  const narrationResult = await generateText({
    model: storyCraftModel,
    temperature: 0.8,
    maxOutputTokens: 1400,
    system: `You are Aurora, an experienced children's storyteller. You craft imaginative, age-appropriate narratives for children aged ${age}.
- Write in warm, engaging language that keeps ${age}-year-old listeners captivated.
- The story must span at least 8 distinct scenes and include a gentle arc with a climax and resolution.
- Include rich sensory detail, light humor, and emotional beats that foster empathy.
- End with a clear, positive moral suitable for young children.
- Avoid frightening imagery; emphasize safety, friendship, learning, and forgiveness.
`,
    prompt,
  });

  const narration = narrationResult.text.trim();
  console.log("[1/4] Narration complete. Characters used:", narration.length);
  return narration;
}

async function structureStoryPages({
  story,
  age,
}: {
  story: string;
  age: AgeBracket;
}): Promise<StoryOutline> {
  console.log("[2/4] Structuring pages with Clara...");
  const structuredResult = await generateObject({
    model: structureModel,
    schema: storyOutlineSchema,
    system: `You are Clara, an expert children's book art director.
You transform full narrative stories into visual-first picture book storyboards.
- Consider child engagement for age ${age}.
- Every page can have between 1 and 4 vignettes (panels) using layouts: single, split-horizontal, split-vertical, three-panel (top big, bottom two), grid-four.
- Each vignette needs a brief bubble text (≤ 35 words) and imagery prompt describing scene composition, characters, and actions.
- Preserve narrative continuity and flow from the provided story.
- Ensure the story covers at least 8 pages with clear beginning, middle, climax, and resolution.
- Conclude with a moral statement for caregivers.

IMPORTANT - COVER PAGE REQUIREMENT:
- Page 1 MUST be the COVER PAGE with layout "single".
- The cover page vignette should have:
  - bubbleText: The story title (exactly as provided in the title field)
  - imageryPrompt: A compelling, eye-catching cover illustration that captures the essence of the entire story, featuring the main character(s) in a dynamic or inviting pose with key visual elements that hint at the adventure. This should be a "book cover" style illustration.
  - narrationGoal: "Introduce the story with an inviting cover that draws children in"
- Pages 2-8+ contain the actual story content.

CRITICAL: Return ONLY the structured JSON object. Do NOT add any explanatory text, commentary, or additional suggestions before or after the JSON. The response must be ONLY valid JSON that matches the schema.`,
    prompt: `Story for adaptation:
"""
${story}
"""

Return ONLY the structured JSON object with no additional commentary.`,
  });

  const hydratedOutline = structuredResult.object;

  console.log(
    "[2/4] Page structure ready. Page count:",
    hydratedOutline.pages.length
  );
  if (!hydratedOutline.moral.trim()) {
    throw new Error("Storyboard agent returned an empty moral; please retry.");
  }
  return hydratedOutline;
}

async function craftStyleSheet({
  story,
  age,
}: {
  story: string;
  age: AgeBracket;
}): Promise<StyleSheet> {
  console.log("[3/4] Designing style guide with Lumen...");
  const styleResult = await generateObject({
    model: styleModel,
    schema: styleSheetSchema,
    system: `You are Lumen, a visionary children's illustration director.
Given the story and age ${age}, produce a cohesive art direction with tone, palette, and character guidance.
- Emphasize kid-friendly color palettes, shapes, and textures.
- Describe main characters' visual traits, outfits, expressions, and silhouettes.
- Detail the world, mood, and any recurring motifs.
- Include rendering notes for consistency across pages.

CRITICAL: Return ONLY the structured JSON object. Do NOT add any explanatory text, commentary, or additional suggestions before or after the JSON. The response must be ONLY valid JSON that matches the schema.`,
    prompt: `Story reference:
"""
${story}
"""

Return ONLY the structured JSON object with no additional commentary.`,
  });

  console.log(
    "[3/4] Style guide ready. Palette colors:",
    styleResult.object.palette.length
  );
  return styleResult.object;
}

type GeneratedPageImage = {
  pageNumber: number;
  layout: StoryOutline["pages"][number]["layout"];
  imageUrl: string;
  promptUsed: string;
};

async function renderPageImages({
  outline,
  style,
}: {
  outline: StoryOutline;
  style: StyleSheet;
}): Promise<GeneratedPageImage[]> {
  const results: GeneratedPageImage[] = [];

  for (const page of outline.pages) {
    const imagePath = join(ASSETS_DIR, `page-${page.pageNumber}.png`);
    const pagePrompt = buildImagePrompt({ page, outline, style });

    // Check if image already exists
    if (fileExists(imagePath)) {
      console.log(
        `[4/4] Page ${page.pageNumber} image already exists, skipping generation...`
      );
      results.push({
        pageNumber: page.pageNumber,
        layout: page.layout,
        imageUrl: imagePath,
        promptUsed: pagePrompt,
      });
      continue;
    }

    console.log(
      `[4/4] Rendering page ${page.pageNumber} of ${outline.pages.length}...`
    );
    await persistText(`prompt-page-${page.pageNumber}.txt`, pagePrompt);

    const imageResult = await experimental_generateImage({
      model: imageModel,
      prompt: pagePrompt,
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
      throw new Error(`Image generation failed for page ${page.pageNumber}`);
    }

    const [firstImage] = imageResult.images;
    const imageData = firstImage as any; // Type cast to access runtime properties

    let savedSuccessfully = false;
    let imageUrl = "";

    if (imageData?.base64Data) {
      // New API format: base64Data property
      await Bun.write(imagePath, Buffer.from(imageData.base64Data, "base64"));
      savedSuccessfully = true;
      imageUrl = imagePath;
    } else if (imageData?.uint8ArrayData) {
      // New API format: uint8ArrayData property
      await Bun.write(imagePath, imageData.uint8ArrayData);
      savedSuccessfully = true;
      imageUrl = imagePath;
    } else if (imageData?.b64_json) {
      // Legacy format: b64_json property
      await Bun.write(imagePath, Buffer.from(imageData.b64_json, "base64"));
      savedSuccessfully = true;
      imageUrl = imagePath;
    } else if (imageData?.data) {
      // Legacy format: data property
      await Bun.write(imagePath, imageData.data);
      savedSuccessfully = true;
      imageUrl = imagePath;
    } else if (imageData?.url) {
      // URL format: fetch and download
      const response = await fetch(imageData.url);
      const arrayBuffer = await response.arrayBuffer();
      await Bun.write(imagePath, arrayBuffer);
      savedSuccessfully = true;
      imageUrl = imageData.url;
    } else {
      console.error(
        `[ERROR] No image data found for page ${page.pageNumber}. Available keys:`,
        imageData ? Object.keys(imageData) : "undefined"
      );
      throw new Error(
        `Image generation returned no usable data for page ${page.pageNumber}`
      );
    }

    if (savedSuccessfully) {
      console.log(`[4/4] Saved image to ${imagePath}`);
      results.push({
        pageNumber: page.pageNumber,
        layout: page.layout,
        imageUrl,
        promptUsed: pagePrompt,
      });
    }
  }

  return results;
}

function buildImagePrompt({
  page,
  outline,
  style,
}: {
  page: StoryOutline["pages"][number];
  outline: StoryOutline;
  style: StyleSheet;
}): string {
  const isCoverPage = page.pageNumber === 1;

  const layoutMap: Record<StoryOutline["pages"][number]["layout"], string> = {
    single: "One full-bleed illustration filling the page",
    "split-horizontal": "Two stacked panels, top and bottom",
    "split-vertical": "Two side-by-side panels",
    "three-panel": "One large panel on top, two smaller panels beneath",
    "grid-four": "Four equal panels arranged in a 2x2 grid",
  };

  const vignetteDescriptions = page.vignettes
    .map(
      (vignette) =>
        `Panel ${vignette.vignetteId}: ${vignette.imageryPrompt} (dialogue bubble: "${vignette.bubbleText}")`
    )
    .join("\n");

  // Special prompt for cover page
  if (isCoverPage) {
    return `Children's picture book COVER illustration for ages ${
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
- Leave space at the top for the title text (do NOT render text in the image)
- The composition should draw children in and make them want to read the story

Character designs: ${style.characterDesign.protagonists
      .map((c) => `${c.name}: ${c.description}`)
      .join("; ")}.
World details: ${style.worldDetails}.
Rendering notes: ${style.renderingNotes}.

Scene description from storyboard:
${vignetteDescriptions}

Style: Clean lines, symmetrical faces, professional children's book cover illustration.
Avoid: Any text or letters in the image, distorted faces, asymmetrical features, uncanny expressions.
Create a beautiful, inviting cover that captures the magic of this children's story.`;
  }

  // Regular page prompt
  return `Picture book page illustration for kids aged ${outline.ageGroup}.
Layout: ${layoutMap[page.layout]}.
Art style: ${style.artStyle}.
Mood: ${style.moodDescriptors.join(", ")}.
Color palette: ${style.palette.join(", ")}.

IMPORTANT: Maintain exact character consistency across all panels.
Character designs: ${style.characterDesign.protagonists
    .map((c) => `${c.name}: ${c.description}`)
    .join("; ")}${
    style.characterDesign.supporting?.length
      ? `; Supporting characters: ${style.characterDesign.supporting
          ?.map((c) => `${c.name}: ${c.description}`)
          .join("; ")}`
      : ""
  }${
    style.characterDesign.antagonists?.length
      ? `; Antagonists: ${style.characterDesign.antagonists
          .map((c) => `${c.name}: ${c.description}`)
          .join("; ")}`
      : ""
  }.
World details: ${style.worldDetails}.
Rendering notes: ${style.renderingNotes}.

Style: Clean lines, symmetrical faces, professional children's book illustration.
Avoid: Distorted faces, asymmetrical features, uncanny expressions.

Panels:
${vignetteDescriptions}
Ensure consistent characters with clear, friendly facial features and kid-friendly charm.`;
}

async function createStory({
  userPrompt,
  age,
}: {
  userPrompt: string;
  age: AgeBracket;
}) {
  console.log("Starting story creation workflow...");
  await persistText("prompt.txt", userPrompt);

  // Step 1: Check for existing narration or generate new one
  let narration = await loadText("narration.txt");
  if (narration) {
    console.log("[1/4] Narration found, loading from disk...");
  } else {
    narration = await createStoryNarration({ prompt: userPrompt, age });
    await persistText("narration.txt", narration);
  }

  if (!narration) {
    throw new Error("Narration agent returned empty text; please retry.");
  }

  // Step 2: Check for existing outline or generate new one
  let outline = await loadJson<StoryOutline>("outline.json");
  if (outline) {
    console.log("[2/4] Outline found, loading from disk...");
  } else {
    outline = await structureStoryPages({ story: narration, age });
    await persistJson("outline.json", outline);
  }

  // Step 3: Check for existing style or generate new one
  let style = await loadJson<StyleSheet>("style.json");
  if (style) {
    console.log("[3/4] Style guide found, loading from disk...");
  } else {
    style = await craftStyleSheet({ story: narration, age });
    await persistJson("style.json", style);
  }

  // Step 3: Generate images (with per-image checks inside)
  const images = await renderPageImages({ outline, style });
  await persistJson("images.json", images);

  const result = {
    userPrompt,
    narration,
    outline,
    style,
    images,
  };

  await persistJson("story-package.json", result);
  console.log("Story creation workflow completed.");

  return result;
}

async function main() {
  // Read prompt from CLI args: `bun run index.ts "your prompt here"`
  // const args = process.argv.slice(2);
  // if (args.length === 0 || !args.join(" ").trim()) {
  //   console.error(
  //     "Usage: bun run index.ts \"<story prompt>\"\nExample: bun run index.ts \"A curious cat explores a magical garden\""
  //   );
  //   process.exit(1);
  // }
  //
  // // Join remaining arguments to support unquoted multi-word prompts
  // const userPrompt = args.join(" ").trim();

  const userPrompt = await Bun.file(
    "./roque-y-el-taller-de-las-llaves-aventureras.txt"
  ).text();

  const age: AgeBracket = 5;

  console.log("Generating story package...");
  const startedAt = Date.now();
  try {
    const storyPackage = await createStory({ userPrompt, age });
    console.log(JSON.stringify(storyPackage, null, 2));
    console.log(`Story package saved under ${OUTPUT_DIR}/story-package.json`);
  } catch (error) {
    console.error("Failed to generate story package:", error);
    process.exitCode = 1;
  } finally {
    console.log(`Workflow finished in ${(Date.now() - startedAt) / 1000}s.`);
  }
}

await main();
