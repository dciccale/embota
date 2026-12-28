import type { WritingStep } from "@embota/world-science";
import { leads, type Member } from "@embota/world-science/look";
import type { Message } from "../messages";
import type { Story } from "../studio";

type Work = [Member, Message, Message];
// What the team does in each step, for the person who waits.
const steps: Record<WritingStep, [Message, Message]> = {
  intake: [
    "Understanding the question",
    "What does your child want to know, and what do they know at this age?",
  ],
  research: [
    "Reading reliable sources",
    "Looking for pages from museums, universities and scientists.",
  ],
  dossier: [
    "Collecting the facts",
    "Every fact goes on a card with the place it comes from.",
  ],
  spine: [
    "Finding the best explanation",
    "Choosing one clear path from the question to the answer.",
  ],
  draft: ["Writing the book", "Only facts with a source can go on a page."],
  edit: [
    "Making every page interesting",
    "Shorter sentences, better comparisons and a reason to turn the page.",
  ],
  check: [
    "Checking every sentence",
    "A scientist and a teacher read the book and ask for corrections.",
  ],
  visuals: [
    "Planning the pictures",
    "Each picture must explain something that the words cannot.",
  ],
  look: ["Choosing the colors", "Colors that are easy to read on every page."],
};
export function workOf(step: WritingStep): Work {
  return [leads[step], ...steps[step]];
}
export const painting: Work = [
  "chameleon",
  "Painting the pictures",
  "Every picture is checked for mistakes, and painted again if it needs it.",
];
export const repainting: Work = [
  "chameleon",
  "Painting a new picture",
  "Your book stays the same until the new picture is ready.",
];
export const placing: Work = [
  "chameleon",
  "Putting the picture on the page",
  "The names need new places on this picture.",
];
export const printing: Work = [
  "chameleon",
  "Preparing your PDF",
  "Putting the pictures, the words and the sources together.",
];
export function scienceActivity(status: Story["book"]["status"]) {
  return status === "writing"
    ? workOf("draft")
    : status === "painting"
      ? painting
      : status === "exporting_pdf"
        ? printing
        : null;
}
