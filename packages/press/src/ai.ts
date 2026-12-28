import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createVertex } from "@ai-sdk/google-vertex";
import { openai } from "@ai-sdk/openai";
import { APICallError, generateImage, generateText, Output } from "ai";
import { imageSize } from "image-size";
import type { z } from "zod";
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
// The text model for one job. It adds up the cost of every call.
export function openDesk() {
  const signal = deadlines();
  const total = { inputTokens: 0, outputTokens: 0 };
  function count(usage: { inputTokens?: number; outputTokens?: number }) {
    total.inputTokens += usage.inputTokens ?? 0;
    total.outputTokens += usage.outputTokens ?? 0;
  }
  return {
    async ask<S extends z.ZodType>({
      schema,
      prompt,
      effort,
      images = [],
    }: {
      schema: S;
      prompt: string;
      // Good writing needs more thought than a check. It costs less than a cent.
      effort?: "high";
      images?: Uint8Array[];
    }): Promise<z.output<S>> {
      const { output, usage } = await generateText({
        model: textModel,
        abortSignal: signal(),
        providerOptions: effort && { openai: { reasoningEffort: effort } },
        output: Output.object({ schema }),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...images.map((data) => ({
                type: "file" as const,
                data,
                mediaType: data[0] === 255 ? "image/jpeg" : "image/png",
              })),
            ],
          },
        ],
      });
      count(usage);
      return schema.parse(output);
    },
    // Read the web. Returns notes and only the pages that were really found.
    async search(prompt: string) {
      const { text, usage, sources } = await generateText({
        model: textModel,
        abortSignal: AbortSignal.timeout(480_000),
        tools: {
          web_search: openai.tools.webSearch({ searchContextSize: "high" }),
        },
        prompt,
      });
      count(usage);
      const pages = new Map(
        sources.flatMap((s) =>
          s.sourceType === "url" ? [[s.url, s.title ?? s.url] as const] : [],
        ),
      );
      return {
        text,
        pages: [...pages].map(([url, title]) => ({ url, title })),
      };
    },
    usage: () => tokens(total),
  };
}
export type Desk = ReturnType<typeof openDesk>;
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
