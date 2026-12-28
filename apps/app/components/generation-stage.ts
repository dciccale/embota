import type { Message } from "./messages";
import type { Story } from "./studio";
import type { team } from "./team-desk";

type Activity = NonNullable<Story["book"]["activity"]>;
type Portrait = (typeof team)[number][0] | "reading";
type Stage =
  Activity | "pdf" | "redraw" | "sample" | "proof" | "finals" | "checks";

export const stages = {
  narrate: ["fox", "Writing the first draft"],
  edit: ["owl", "Shaping the story"],
  readThrough: ["owl", "Checking the read-aloud rhythm"],
  design: ["rabbit", "Designing the cast"],
  sheet: ["rabbit", "Drawing the character sheet"],
  storyboard: ["bear", "Planning the illustrations"],
  review: ["owl", "Reviewing the storyboard"],
  translate: ["owl", "Translating your book"],
  cover: ["bear", "Painting the cover"],
  coverQA: ["owl", "Checking the cover"],
  pageEdit: ["bear", "Reworking an illustration"],
  pageCheck: ["owl", "Checking the new illustration"],
  pdf: ["reading", "Preparing your PDF"],
  redraw: ["bear", "Updating your artwork"],
  sample: ["bear", "Drawing your sample"],
  proof: ["bear", "Drawing your proof"],
  finals: ["bear", "Illustrating your book"],
  checks: ["owl", "Checking the illustrations"],
} satisfies Record<Stage, [Portrait, Message]>;

type Progress = Pick<
  Story["book"],
  "status" | "activity" | "edition" | "pendingRedraw" | "coverKey"
> & {
  hasNarration: boolean;
  hasDesign: boolean;
};

export function generationStage(
  book: Progress,
  pages?: Story["pages"],
): Stage | null {
  if (book.status === "exporting_pdf") return "pdf";
  if (!book.status.startsWith("generating_")) return null;
  if (book.activity) return book.activity;
  // Between actions, use the results already saved by the workflow.
  if (book.status === "generating_bible") {
    if (!book.hasNarration) return "narrate";
    if (!book.hasDesign) return "design";
    if (book.edition === "preview" && pages?.length === 0) return "storyboard";
    return "sheet";
  }
  if (book.status === "generating_storyboard") return "storyboard";
  if (book.pendingRedraw) return "redraw";
  if (book.status === "generating_drafts")
    return book.edition === "preview" ? "sample" : "proof";
  if (!book.coverKey) return "cover";
  if (pages?.length && pages.every((p) => p.version?.tier === "final"))
    return "checks";
  return "finals";
}
