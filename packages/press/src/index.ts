export const models = {
  text: "gpt-6-luna",
  draft: "gemini-3.1-flash-lite-image",
  final: "gemini-nano-banana-3",
} as const;
export type Tier = "draft" | "final";
export const ratios = {
  landscape: "4:3",
  portrait: "3:4",
  square: "1:1",
} as const;
export type AspectRatio = keyof typeof ratios;
// Techniques that every kind of book can use. A style never names a subject.
export const drawingStyles = [
  {
    name: "Gouache",
    image: "gouache",
    technique:
      "opaque matte paint, visible brush strokes, soft edges and layered flat colour",
  },
  {
    name: "Watercolor",
    image: "watercolor",
    technique:
      "transparent washes, soft blooms, light pencil lines and the white of the paper",
  },
  {
    name: "Paper cutout",
    image: "paper-cutout",
    technique:
      "layers of cut paper, crisp edges, small soft shadows between layers and visible paper fibre",
  },
  {
    name: "Colored pencil",
    image: "colored-pencil",
    technique:
      "visible pencil strokes, layered colour, soft blending and the grain of the paper",
  },
  {
    name: "Vintage comic",
    image: "vintage-comic",
    technique:
      "bold ink outlines, flat limited colours, printed halftone dots and slightly aged paper",
  },
] as const;
export function estimate(
  model: string,
  inputTokens = 0,
  outputTokens = 0,
  imageCount = 0,
) {
  const costMicros =
    model === models.text
      ? Math.ceil(inputTokens * 0.1 + outputTokens * 0.5)
      : imageCount * (model === models.draft ? 15000 : 70000);
  return { model, inputTokens, outputTokens, imageCount, costMicros };
}
// The words for a painter. A custom style has no saved technique.
export function technique(style: string) {
  const known = drawingStyles.find(({ name }) => name === style);
  return known ? `${known.name}: ${known.technique}` : style;
}
// What a kind of book promises. The front desk reads it to choose a world.
export type Charter = {
  name: string;
  promise: string;
  covers: string[];
  leavesToOthers: string[];
};
