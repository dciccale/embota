import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createVertex } from "@ai-sdk/google-vertex";
import { openai } from "@ai-sdk/openai";
import { APICallError, generateImage } from "ai";
import { imageSize } from "image-size";
import { type AspectRatio, estimate, models, ratios, type Tier } from "./index";
import { vertexAuth } from "./vertex";

export const textModel = openai(models.text);
// Stop hung requests before Convex ends the whole action at ten minutes.
export function deadlines() {
  const action = AbortSignal.timeout(540_000);
  return () => AbortSignal.any([action, AbortSignal.timeout(240_000)]);
}
export function tokens(usage: { inputTokens?: number; outputTokens?: number }) {
  return estimate(models.text, usage.inputTokens, usage.outputTokens);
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
  aspectRatio: AspectRatio;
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
    abortSignal: AbortSignal.timeout(240_000),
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
// The provider has no free capacity. The same request can work later.
export function isBusy(error: unknown) {
  return (
    APICallError.isInstance(error) &&
    (error.statusCode === 429 || error.statusCode === 503)
  );
}
