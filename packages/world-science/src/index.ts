import { z } from "zod";

export {
  applyEdit,
  type Check,
  checkId,
  type Edit,
  editOf,
  editSchema,
  mainPicture,
  openPoints,
  sourcesFor,
} from "./edition";
export { best, type Fault, isUsable, total, weights } from "./faults";

export {
  type Anchor,
  addressOf,
  captionsFor,
  needsScaleNote,
  pageColors,
  pageSize,
  pill,
  placeNames,
  type Rgb,
  smallestText,
  textSizeFor,
  thingsFor,
} from "./layout";

// Safe for the browser. The prompts are in ./engine.
export const ages = { min: 3, max: 12 } as const;
export const bookPages = 8;
export const orderSchema = z.object({
  request: z.string().trim().min(3).max(4000),
  age: z.number().int().min(ages.min).max(ages.max),
  language: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  pages: z.number().int().min(4).max(12).default(bookPages),
  style: z.string().trim().min(1).max(120),
});
export type Order = z.output<typeof orderSchema>;
// The order of the work. Each step reads the results of the steps before it.
export const writingSteps = [
  "intake",
  "research",
  "dossier",
  "spine",
  "draft",
  "edit",
  "check",
  "visuals",
  "look",
] as const;
export type WritingStep = (typeof writingSteps)[number];
