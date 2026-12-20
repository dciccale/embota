import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createVertex } from "@ai-sdk/google-vertex";
import { openai } from "@ai-sdk/openai";
import { generateImage, generateText, Output } from "ai";
import { imageSize } from "image-size";
import { z } from "zod";
import {
  type Bible,
  type Brief,
  bibleSchema,
  compositionIssue,
  estimate,
  models,
  ratios,
  storyboardPrompt,
  storyboardSchema,
  type Tier,
} from "./index";
import { vertexAuth } from "./vertex";

const textModel = openai(models.text);
function tokens(usage: { inputTokens?: number; outputTokens?: number }) {
  return estimate(models.text, usage.inputTokens, usage.outputTokens);
}
export async function narrate(brief: Brief) {
  const { text, usage } = await generateText({
    model: textModel,
    prompt:
      "Write a complete original, child-safe read-aloud story for the requested age, language and page count. Start with a concrete sensory hook. Let a character want something, try, face a surprise, react and make a choice. Use lively dialogue, sound, anticipation and a refrain young listeners can join in. Earn the ending through action and finish with an image or callback. Leave room for the last scene. Write only prose. Follow the story brief. " +
      JSON.stringify(brief),
  });
  return {
    value: z.string().trim().min(1).max(32000).parse(text),
    usage: tokens(usage),
  };
}
export async function design(brief: Brief, narration: string) {
  const { output, usage } = await generateText({
    model: textModel,
    output: Output.object({ schema: bibleSchema }),
    prompt:
      "Design a canonical children's book style guide and cover for this story. Give each recurring character a unique lowercase ASCII slug, explicit apparent age, proportions, hair color, facial features, precise silhouette, outfit and color names with hex values. Use the specified language for the title and subtitle. Use an empty subtitle when unnecessary. The cover imagery prompt must describe only a visual scene. Never include story dialogue, text or speech balloons in it. " +
      JSON.stringify({ brief, narration }),
  });
  return { value: output, usage: tokens(usage) };
}
export async function storyboard(
  brief: Brief,
  narration: string,
  bible: Bible,
) {
  const prompt = storyboardPrompt(brief, narration, bible);
  const schema = storyboardSchema(bible, brief.targetPageCount);
  let issue = "";
  let input = 0;
  let generated = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { output, usage } = await generateText({
      model: textModel,
      output: Output.object({ schema }),
      prompt: issue
        ? `${prompt}\nCorrect the previous layout choice. ${issue}`
        : prompt,
    });
    input += usage.inputTokens ?? 0;
    generated += usage.outputTokens ?? 0;
    issue = compositionIssue(brief.composition, output.pages) ?? "";
    if (!issue)
      return {
        value: output.pages,
        usage: estimate(models.text, input, generated),
      };
  }
  throw Error(issue);
}
export async function illustrate({
  tier,
  prompt,
  images = [],
  aspectRatio,
}: {
  tier: Tier;
  prompt: string;
  images?: Uint8Array[];
  aspectRatio: Brief["aspectRatio"];
}) {
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  const provider = project
    ? createVertex({
        project,
        location: process.env.GOOGLE_CLOUD_LOCATION ?? "global",
        googleAuthOptions: vertexAuth(),
      })
    : createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY });
  const model = models[tier];
  const { image, usage } = await generateImage({
    model: provider.image(model),
    prompt: images.length ? { text: prompt, images } : prompt,
    aspectRatio: ratios[aspectRatio],
    providerOptions: {
      [project ? "googleVertex" : "google"]: {
        imageConfig: { imageSize: tier === "draft" ? "1K" : "2K" },
      },
    },
    maxRetries: 0,
  });
  const value = image.uint8Array;
  const { width, height, type } = imageSize(value);
  if (type !== "png" && type !== "jpg")
    throw new Error("Expected PNG or JPEG artwork");
  const [x, y] = ratios[aspectRatio].split(":").map(Number);
  if (!x || !y || Math.abs(width / height - x / y) > 0.04)
    throw Error("Unexpected image aspect ratio");
  return {
    value,
    width,
    height,
    type,
    usage: estimate(model, usage.inputTokens, usage.outputTokens, 1),
  };
}
export function editPrompt(instruction: string) {
  return (
    "Edit the first image only. The second is the character sheet. Preserve composition, identities and all unaffected details. Keep the image text-free. Requested change: " +
    instruction
  );
}
export async function inspect(spec: unknown, images: Uint8Array[]) {
  const { output, usage } = await generateText({
    model: textModel,
    output: Output.object({
      schema: z.object({ issues: z.array(z.string()) }),
    }),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text:
              "Check the last image against the given spec and any preceding character reference. List only visible defects, incorrect panel count, character drift (compare apparent age, hair color, facial features, proportions and clothing), speaker placement or text errors. If text-free art is requested, dialogue is overlaid later. Do not estimate aspect ratios or resolution. File dimensions are checked separately. For covers, flag any lettering other than the exact title and subtitle. Empty issues means pass. " +
              JSON.stringify(spec),
          },
          ...images.map((image) => ({
            type: "file" as const,
            data: image,
            mediaType: image[0] === 255 ? "image/jpeg" : "image/png",
          })),
        ],
      },
    ],
  });
  return { value: output.issues, usage: tokens(usage) };
}
