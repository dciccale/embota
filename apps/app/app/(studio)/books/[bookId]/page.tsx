"use client";
import { api } from "@embota/backend/api";
import { isPaid, offers } from "@embota/backend/catalog";
import { useConvexAuth, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { Billing } from "@/components/billing";
import { Characters } from "@/components/characters";
import { Draft } from "@/components/draft";
import { Editors } from "@/components/editors";
import { GenerationProgress } from "@/components/generation-progress";
import { useLanguage } from "@/components/language";
import { OpeningBook } from "@/components/opening-book";
import { Recovery } from "@/components/recovery";
import { Review } from "@/components/review";
import { SharedBook } from "@/components/shared-book";
import { Spreads } from "@/components/spreads";
import { type Story, Studio } from "@/components/studio";
import { TeamStrip } from "@/components/team-desk";

function BookLoading() {
  const { t } = useLanguage();
  return (
    <section className="workshop">
      <div className="work-title" aria-hidden="true">
        <div>
          <span className="kicker">{t("Book studio")}</span>
          <div className="skeleton book-title-line" />
          <div className="skeleton book-meta-line" />
        </div>
      </div>
      <TeamStrip />
      <div className="stage opening-stage">
        <OpeningBook>{t("Opening your book…")}</OpeningBook>
      </div>
    </section>
  );
}

function Book({ story }: { story: Story }) {
  const { t, label } = useLanguage();
  const { book } = story;
  if (!story.canEdit && book.status !== "deleting")
    return (
      <section className="workshop">
        <div className="work-title">
          <div>
            <span className="kicker">{t("Shared book")}</span>
            <h1>{book.title}</h1>
          </div>
        </div>
        <SharedBook story={story} />
      </section>
    );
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
    generating_bible: t("Your creative team"),
    generating_storyboard: t("Your creative team"),
    generating_drafts:
      book.edition === "preview"
        ? t("Illustrated sample")
        : t("Illustrated proof"),
    generating_finals: t("Final artwork"),
    exporting_pdf: t("Book export"),
    failed: t("Work paused"),
    deleting: t("Removing this book"),
  }[book.status];
  return (
    <section className="workshop">
      <div className="work-title">
        <div>
          <span className="kicker">{status}</span>
          <h1>
            {book.coverSpec ? book.title : book.draftTitle || t("Your story")}
          </h1>
          <p>
            {book.targetPageCount}{" "}
            {book.targetPageCount === 1 ? t("page") : t("pages")} ·{" "}
            {label(book.artStylePreset)} · {book.language.toUpperCase()}
          </p>
        </div>
        {story.canChooseEditors && <Editors story={story} />}
        {isPaid(book.edition) && book.redraws !== undefined && (
          <div className="balance">
            <strong>{offers[book.edition].name}</strong>
            <span>
              {book.redraws}{" "}
              {book.redraws === 1 ? t("redraw left") : t("redraws left")}
            </span>
          </div>
        )}
      </div>
      {book.status === "failed" ? (
        <Recovery story={story} />
      ) : book.status === "plan_ready" || book.status === "preview_ready" ? (
        <Review story={story} key={book._id} />
      ) : characters ? (
        <>
          <Billing story={story} />
          <Characters {...story} />
        </>
      ) : editable ? (
        <Spreads {...story} key={book._id} />
      ) : book.status === "deleting" ? (
        <p role="status">{t("Removing this book…")}</p>
      ) : (
        <GenerationProgress story={story} />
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
  const { t } = useLanguage();
  const { bookId } = useParams<{ bookId: string }>();
  const { isAuthenticated } = useConvexAuth();
  // Start the book query with the page, once Convex verifies the session.
  const story = useQuery(api.books.get, isAuthenticated ? { bookId } : "skip");
  return (
    <Studio fallback={<BookLoading />}>
      {story === undefined ? (
        <BookLoading />
      ) : story === null ? (
        <p className="heading">{t("Book unavailable.")}</p>
      ) : (
        <Book story={story} key={bookId} />
      )}
    </Studio>
  );
}
