import { z } from "zod";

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

export const storyOutlineSchema = storyOutlineModelSchema.extend({
  pages: z.array(pageSchema).min(8),
  moral: z.string(),
});

export const styleSheetSchema = z.object({
  palette: z.array(z.string()).min(3),
  artStyle: z.string(),
  moodDescriptors: z.array(z.string()).min(2),
  characterDesign: z.object({
    protagonists: z.array(
      z.object({ name: z.string(), description: z.string() }),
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

export type StoryOutline = z.infer<typeof storyOutlineSchema>;
export type StyleSheet = z.infer<typeof styleSheetSchema>;
