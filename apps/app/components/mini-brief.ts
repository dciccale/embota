import type { Language } from "@embota/ui/lib/language";
import { briefSchema } from "@embota/world-stories";
import { z } from "zod";

export const editorStorageKey = "embota.editor";
export const miniStorageKey = "embota.mini";
export const miniIdeaLimit = 1200;
export const editorIdeaLimit = 24000;
export const bookDraft = z.object({
  idea: z.string().max(editorIdeaLimit),
  language: z.string().length(2),
  age: z.string().regex(/^[1-8]$/),
  style: z.string().trim().min(1),
  name: z.string().max(54),
  looks: z.string().max(300),
  friend: z.string().max(200),
});
export const editorDraft = bookDraft.extend({
  layout: briefSchema
    .pick({
      keepNarration: true,
      targetPageCount: true,
      aspectRatio: true,
      composition: true,
    })
    .optional(),
});
export type BookDraft = z.infer<typeof editorDraft>;

export const miniAnswers = bookDraft.extend({
  idea: z.string().max(miniIdeaLimit).trim().min(1),
  name: bookDraft.shape.name.trim().min(1),
  looks: bookDraft.shape.looks.trim(),
  friend: bookDraft.shape.friend.trim(),
});

export function miniBrief(
  answers: z.infer<typeof miniAnswers>,
  lang: Language,
) {
  const { idea, language, age, style, name, looks, friend } = answers;
  const es = lang === "es";
  const lines = [
    `${es ? "Historia" : "Story"}: ${idea}`,
    `${es ? "Protagonista" : "Main character"}: ${name}`,
  ];
  if (looks) lines.push(`${es ? "Aspecto" : "Appearance"}: ${looks}`);
  if (friend) lines.push(`${es ? "Compañía" : "Companion"}: ${friend}`);
  return {
    ageGroup: Number(age),
    language,
    artStylePreset: style,
    userPrompt: lines.join("\n"),
  };
}
