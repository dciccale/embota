"use client";
import { api } from "@embota/backend/api";
import { useMutation } from "convex/react";
import { Layers, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/components/language";
import { Billing } from "./billing";
import { Board, scenes } from "./board";
import { useConfirmation } from "./confirmation";
import { type Story, useAssets, useTask, useUnsavedChanges } from "./studio";
import { TeamDesk } from "./team-desk";

function snapshot(story: Story) {
  return {
    revision: story.book.revision,
    pages: scenes(story),
    artNotes: story.characters.map((c) => ({
      slug: c.slug,
      note: c.artNote ?? "",
    })),
  };
}

export function Review({ story }: { story: Story }) {
  const { t, lang } = useLanguage();
  const { book, pages, characters } = story;
  const [edits, set] = useState<ReturnType<typeof snapshot> | null>(null);
  const [order, reorder] = useState(false);
  const { run, busy, notice } = useTask();
  const ask = useConfirmation();
  const illustrate = useMutation(api.billing.illustrateSample);
  const save = useMutation(api.books.savePages);
  const sheet = characters[0]?.sheetImageKey;
  const asset = useAssets(book._id, [
    sheet,
    ...pages.map((p) => p.version?.imageKey),
  ]);
  useUnsavedChanges(!!edits);
  const data = edits ?? snapshot(story);
  const stale = !!edits && edits.revision !== book.revision;
  const locked = !!story.pendingPlan || busy;
  const samples = pages.filter((page) => page.version?.tier === "draft");
  const flagged = samples.filter((page) => page.version?.qaIssues.length);
  const sampleLabel = samples.length === 1 ? t("page") : t("pages");
  const numbers = samples.map((p) => p.pageNumber).join(t(" and "));
  // Spanish needs an article before page numbers.
  const article = (count: number) =>
    lang === "es" ? (count === 1 ? "la " : "las ") : "";
  const testRedraws = book.testSampleRedraws ?? 0;
  const redrawsUsed = book.sampleRedrawn && testRedraws === 0;
  const canRedraw = story.creator && !redrawsUsed && !story.pendingPlan;
  async function redraw() {
    if (
      !(await ask({
        title: t("Redraw your sample?"),
        description: (
          <>
            <p>
              {t("We’ll replace the artwork on")} {article(samples.length)}
              {sampleLabel} {numbers}{" "}
              {t(
                "using your saved notes. Your words and layouts stay the same.",
              )}
            </p>
            <p>
              {book.sheetNeedsUpdate
                ? t("We’ll update the character sheet first.")
                : t("We’ll keep your current character sheet.")}{" "}
              {testRedraws > 0
                ? t("This uses one test redraw.")
                : t(
                    "This uses your one free sample redraw. No payment is needed.",
                  )}
            </p>
          </>
        ),
        accept: t("Redraw sample"),
        cancel: t("Keep current sample"),
      }))
    )
      return;
    await run(() =>
      illustrate({ bookId: book._id, revision: book.revision, redraw: true }),
    );
  }
  const empty = data.pages.find((p) =>
    p.vignettes.some((v) => !v.imageryPrompt.trim()),
  );
  if (!book.styleSheet) return <p>{t("Loading the design…")}</p>;
  if (order)
    return (
      <div className="order-view">
        <div className="row">
          <h2>{t("Arrange your story")}</h2>
        </div>
        <p>{t("Move a page with its dialogue and illustrations.")}</p>
        <Board story={story} asset={asset} close={() => reorder(false)} />
      </div>
    );
  return (
    <>
      <div className="tools review-tools">
        <button
          type="button"
          disabled={locked || !!edits || pages.length < 2}
          onClick={() => reorder(true)}
        >
          <Layers size={16} /> {t("Reorder pages")}
        </button>
        <Billing story={story} disabled={busy || !!edits} />
      </div>
      {book.status === "plan_ready" ? (
        <p className="review-intro">
          {t(
            "Review all four contributions before you order. Try different layouts and edit the words in each panel. Your illustrated sample is still available.",
          )}
        </p>
      ) : (
        <section className="sample-review" aria-label={t("Illustrated sample")}>
          <div>
            <strong>
              {book.sheetNeedsUpdate
                ? t("Your sample still shows the previous character designs")
                : book.sampleRedrawn
                  ? t("Sample redrawn")
                  : t("Illustrated sample")}{" "}
              · {sampleLabel} {numbers}
            </strong>
            {flagged.length > 0 && (
              <p>
                {t("Check")} {article(flagged.length)}
                {flagged.length === 1 ? t("page") : t("pages")}{" "}
                {flagged.map((p) => p.pageNumber).join(t(" and "))}{" "}
                {t("for possible illustration mistakes.")}
              </p>
            )}
            <p>
              {story.pendingPlan
                ? t("Finish or cancel checkout to continue.")
                : redrawsUsed
                  ? t(
                      "Free redraw used. Further design and scene changes apply to the paid book.",
                    )
                  : !story.creator
                    ? t("Only the book’s creator can redraw the sample.")
                    : testRedraws > 0
                      ? lang === "es"
                        ? `${testRedraws === 1 ? "Queda un redibujo de prueba" : `Quedan ${testRedraws} redibujos de prueba`}.${edits ? " Guarda primero tus cambios." : ""}`
                        : `${testRedraws} test redraw${testRedraws === 1 ? "" : "s"} left.${edits ? " Save your edits first." : ""}`
                      : edits
                        ? t(
                            "Save your edits first. You can then redraw the sample once for free.",
                          )
                        : t(
                            "One free redraw included. Use Designer to change a character throughout the book or Illustrator to change one scene.",
                          )}
            </p>
            {!edits && notice}
          </div>
          {canRedraw && (
            <button type="button" onClick={redraw} disabled={locked || !!edits}>
              <RefreshCw size={16} /> {t("Redraw sample")}
            </button>
          )}
        </section>
      )}
      <TeamDesk
        pages={data.pages}
        cast={characters.map((c, i) => ({
          ...c,
          artNote: data.artNotes[i]?.note,
        }))}
        palette={book.styleSheet}
        ratio={book.aspectRatio}
        locked={locked}
        brief={book.userPrompt}
        original={book.firstDraft}
        narration={book.narration}
        sheet={asset(sheet)}
        sampleRedrawn={redrawsUsed}
        samples={pages.map((p) =>
          p.version
            ? {
                image: asset(p.version.imageKey),
                issues: p.version.qaIssues,
                lowCaptions: p.version.lowCaptions,
              }
            : null,
        )}
        updatePage={(i, p) =>
          set({
            ...data,
            pages: data.pages.map((old, j) =>
              j === i ? { ...p, id: old.id } : old,
            ),
          })
        }
        updateNote={(slug, note) =>
          set({
            ...data,
            artNotes: data.artNotes.map((n) =>
              n.slug === slug ? { slug, note } : n,
            ),
          })
        }
      />
      {edits && (
        <div className="bar row review-save">
          <div role="status">
            {stale
              ? t(
                  "This book changed elsewhere. Discard these edits to load the latest version.",
                )
              : empty
                ? lang === "es"
                  ? `Añade notas de ilustración a todas las viñetas de la página ${empty.pageNumber}.`
                  : `Add illustration notes to every panel on page ${empty.pageNumber}.`
                : t("Save your edits before continuing.")}
            {notice}
          </div>
          <div className="cluster">
            <button type="button" disabled={busy} onClick={() => set(null)}>
              {t("Discard edits")}
            </button>
            <button
              type="button"
              className="primary"
              disabled={locked || stale || !!empty}
              onClick={() =>
                run(async () => {
                  await save({ bookId: book._id, ...edits });
                  set(null);
                })
              }
            >
              {t("Save changes")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
