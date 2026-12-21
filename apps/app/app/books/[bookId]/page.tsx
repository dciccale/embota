"use client";
import { api } from "@embota/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { Billing } from "@/components/billing";
import { Characters } from "@/components/characters";
import { Draft } from "@/components/draft";
import { useLanguage } from "@/components/language";
import { Review } from "@/components/review";
import { Spreads } from "@/components/spreads";
import { Studio, useTask } from "@/components/studio";

function Book() {
  const { t, label } = useLanguage();
  const { bookId } = useParams<{ bookId: string }>();
  const story = useQuery(api.books.get, { bookId });
  const run = useMutation(api.books.run),
    task = useTask();
  if (!story)
    return (
      <p className="heading">
        {story === undefined ? t("Opening your book…") : t("Book unavailable.")}
      </p>
    );
  const { book } = story;
  if (book.status === "draft") return <Draft story={story} key={book._id} />;
  const editable = [
    "ready",
    "reviewing_drafts",
    "awaiting_storyboard_approval",
  ].includes(book.status);
  const characters = book.status === "awaiting_character_approval";
  const status = {
    ready: t("Book studio"),
    reviewing_drafts: t("Illustrated proof"),
    plan_ready: t("Story review · Free"),
    preview_ready: t("Illustrated sample · Free"),
    awaiting_storyboard_approval: t("Storyboard"),
    awaiting_character_approval: t("Characters"),
    generating_bible: t("Designing the cast"),
    generating_storyboard: t("Planning the pages"),
    generating_drafts: t("Drawing the preview"),
    generating_finals: t("Illustrating your book"),
    exporting_pdf: t("Preparing your PDF"),
    failed: t("Work paused"),
    deleting: t("Removing this book"),
  }[book.status];
  return (
    <section className="workshop">
      <div className="work-title">
        <div>
          <span className="kicker">{status}</span>
          <h1>{book.title}</h1>
          <p>
            {book.targetPageCount}{" "}
            {book.targetPageCount === 1 ? t("page") : t("pages")} ·{" "}
            {label(book.artStylePreset)} · {book.language.toUpperCase()}
          </p>
        </div>
        {book.redraws !== undefined && (
          <div className="balance">
            <strong>
              {book.edition === "studio" ? "Studio" : "Storybook"}
            </strong>
            <span>
              {book.redraws}{" "}
              {book.redraws === 1 ? t("redraw left") : t("redraws left")}
            </span>
          </div>
        )}
      </div>
      {book.status === "failed" ? (
        <div className="card stack">
          <p className="error">{book.errorMessage}</p>
          {task.notice}
          <button
            type="button"
            disabled={task.busy}
            onClick={() =>
              task.run(() =>
                run({ bookId: book._id, action: { kind: "retry" } }),
              )
            }
          >
            {t("Retry failed step")}
          </button>
        </div>
      ) : book.status === "plan_ready" || book.status === "preview_ready" ? (
        <Review story={story} key={book._id} />
      ) : characters ? (
        <>
          <Billing story={story} />
          <Characters {...story} />
        </>
      ) : editable ? (
        <Spreads {...story} key={book._id} />
      ) : (
        <div className="working stage" role="status">
          <h2>{status}…</h2>
          <p>{t("You can close this tab and come back from your library.")}</p>
        </div>
      )}
      {book.narration && book.edition !== "preview" && (
        <details className="manuscript card">
          <summary>{t("Read the original manuscript")}</summary>
          <p>{book.narration}</p>
          <small>
            {t(
              "Page edits change your book and future PDFs. The original text stays here for reference.",
            )}
          </small>
        </details>
      )}
    </section>
  );
}
export default function Page() {
  return (
    <Studio>
      <Book />
    </Studio>
  );
}
