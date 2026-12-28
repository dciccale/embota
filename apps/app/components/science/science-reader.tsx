import type { api } from "@embota/backend/api";
import { BookReader } from "@embota/ui/components/book-reader";
import { type Anchor, type Edit, pageSize } from "@embota/world-science";
import type { FunctionReturnType } from "convex/server";
import { FilePenLine } from "lucide-react";
import { useLanguage } from "../language";
import { Art, type useAssets } from "../studio";
import { LastPage, type Source, SpreadPage } from "./science-page";

export type Science = NonNullable<
  FunctionReturnType<typeof api.science.books.get>
>;
export type Edition = NonNullable<
  FunctionReturnType<typeof api.science.edits.get>
>;
// The book as it is now, with the changes that are not saved yet.
export type Draft = { text: Edit; labels: Anchor[][] };

// The PDF prints the first nine sources.
export function allSources({ spreads, activitySources }: Edition): Source[] {
  const all = [...spreads.flatMap((s) => s.sources), ...activitySources];
  return [...new Map(all.map((s) => [s.url, s])).values()].slice(0, 9);
}

export function ScienceReader({
  story,
  edition,
  draft,
  asset,
  edit,
}: {
  story: Science;
  edition: Edition;
  draft: Draft;
  asset: ReturnType<typeof useAssets>;
  edit?: (page: number) => void;
}) {
  const { t, readerLabels } = useLanguage();
  const { age, language } = story.book;
  const { look, cover, spreads } = edition;
  return (
    <section className="stage">
      <BookReader
        title={draft.text.title}
        labels={readerLabels}
        ratio={pageSize.width / pageSize.height}
        hasCover
        pages={[
          {
            id: "cover",
            content: (
              <Art image={asset(cover.key)} alt={t("Cover")} loading="eager" />
            ),
          },
          ...draft.text.spreads.map((spread, i) => ({
            id: `page-${i + 1}`,
            content: (
              <SpreadPage
                look={look}
                spread={spread}
                number={i + 1}
                image={asset(spreads[i]?.key)}
                labels={draft.labels[i] ?? []}
                age={age}
                language={language}
                scaleNote={!!spreads[i]?.scaleNote}
                alt={t("Page ") + (i + 1)}
              />
            ),
          })),
          {
            id: "last",
            content: (
              <LastPage
                look={look}
                text={draft.text}
                sources={allSources(edition)}
                language={language}
              />
            ),
          },
        ]}
        renderTools={
          edit &&
          ((numbers) =>
            numbers.map((number) => (
              <button type="button" key={number} onClick={() => edit(number)}>
                <FilePenLine size={15} /> {t("Edit page")} {number}
              </button>
            )))
        }
      />
    </section>
  );
}
