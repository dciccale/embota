import { z } from "zod";
import { best, type Fault, weights } from "./faults";
import type { Notes, Text } from "./plan";

// What a parent can change in a finished book. Safe for the browser.
const line = (max: number) => z.string().trim().min(1).max(max);
export const editSchema = z.object({
  title: line(90),
  spreads: z.array(
    z.object({
      heading: line(120),
      body: line(1600),
      aside: z.string().trim().max(300),
    }),
  ),
  words: z
    .array(z.object({ word: line(60), meaning: line(320) }))
    .min(2)
    .max(8),
  tryIt: z.object({
    title: line(120),
    need: z.array(line(120)).min(1).max(6),
    steps: z.array(line(340)).min(2).max(5),
    why: line(520),
  }),
});
export type Edit = z.output<typeof editSchema>;
export function editOf({ title, spreads, words, tryIt }: Text): Edit {
  const { factIds: _, ...activity } = tryIt;
  return {
    title,
    words,
    tryIt: activity,
    spreads: spreads.map(({ heading, body, aside }) => ({
      heading,
      body,
      aside: aside ?? "",
    })),
  };
}
// The parent changes words. The sources of each page stay.
export function applyEdit(book: Text, edit: Edit): Text {
  return {
    title: edit.title,
    words: edit.words,
    tryIt: { ...edit.tryIt, factIds: book.tryIt.factIds },
    spreads: book.spreads.map((spread, i) => {
      const changed = edit.spreads[i];
      return changed
        ? { ...spread, ...changed, aside: changed.aside || null }
        : spread;
    }),
  };
}

// Pages of a book: 0 is the cover, then the spreads, then the last page.
export type Check = { page: number; text: string };
export const checkId = ({ page, text }: Check) => `${page}|${text}`;
type Painted = {
  _id: string;
  picture: string;
  faults?: Fault[];
  picked?: number;
};
type Finished = { page: number; problems: string[]; sources: string[] };
// No book waits for a perfect review. The parent gets the open points.
export function openPoints(
  check: Notes["check"],
  book: Text,
  pictures: Painted[],
  pages: Finished[],
): Check[] {
  const cover = best(pictures.filter((p) => p.picture === "cover"));
  const { tryIt, words } = book;
  const text = [
    [
      book.title,
      ...words.map((w) => `${w.word}: ${w.meaning}`),
      ...[tryIt.title, ...tryIt.need, ...tryIt.steps, tryIt.why],
    ].join("\n"),
    ...book.spreads.map((s) => `${s.heading}\n${s.body}\n${s.aside ?? ""}`),
  ];
  return [
    ...(cover?.faults ?? [])
      .filter((f) => f.weight >= weights.lettering)
      .map((f) => ({ page: 0, text: f.text })),
    ...pages.flatMap(({ page, sources, problems }) => {
      // The faults of the parts of a diagram are notes for the painter.
      const painted =
        sources.length === 1
          ? pictures.find((p) => p._id === sources[0])
          : undefined;
      const seen = (painted?.faults ?? [])
        .filter((f) => f.weight >= weights.science)
        .map((f) => f.text);
      // The last reader saw the finished page, so its words come first.
      return (problems.length ? problems : seen).map((text) => ({
        page,
        text,
      }));
    }),
    // The reviewers still disagree with these sentences after two repairs.
    ...(check.rounds[2] ?? [])
      .filter((p) => p.kind !== "level" && p.kind !== "dull")
      // The parent already changed the sentence.
      .filter(
        (p) =>
          !p.quote || check.book === book || text[p.where]?.includes(p.quote),
      )
      .map((p) => ({
        page: p.where || book.spreads.length + 1,
        text: p.quote ? `«${p.quote}» → ${p.fix}` : p.fix,
      })),
  ].sort((a, b) => a.page - b.page);
}
// The pages of the web where the facts of one spread come from.
export function sourcesFor(
  { dossier, research }: Pick<Notes, "dossier" | "research">,
  factIds: string[],
) {
  const urls = new Set(
    dossier.facts
      .filter((f) => factIds.includes(f.id))
      .flatMap((f) => f.sourceUrls)
      .filter((url) => /^https?:\/\//.test(url)),
  );
  return [...urls].map((url) => ({
    url,
    title: research.pages.find((p) => p.url === url)?.title ?? url,
  }));
}
// A parent can ask for a new version of this picture. A diagram has several.
export const mainPicture = (page: number, isDiagram: boolean) =>
  page === 0 ? "cover" : `page-${page}${isDiagram ? "-parts" : ""}`;
