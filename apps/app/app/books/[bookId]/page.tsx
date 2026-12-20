"use client";
import { api } from "@embota/backend/api";
import { useMutation, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { Billing } from "@/components/billing";
import { Characters } from "@/components/characters";
import { Draft } from "@/components/draft";
import { Review } from "@/components/review";
import { Spreads } from "@/components/spreads";
import { Studio, useTask } from "@/components/studio";

function Book() {
  const { bookId } = useParams<{ bookId: string }>();
  const story = useQuery(api.books.get, { bookId });
  const run = useMutation(api.books.run),
    task = useTask();
  if (!story)
    return (
      <p className="heading">
        {story === undefined ? "Opening your book…" : "Book unavailable."}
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
    ready: "Book studio",
    reviewing_drafts: "Illustrated proof",
    plan_ready: "Story review · Free",
    preview_ready: "Illustrated sample · Free",
    awaiting_storyboard_approval: "Storyboard",
    awaiting_character_approval: "Characters",
    generating_bible: "Designing the cast",
    generating_storyboard: "Planning the pages",
    generating_drafts: "Drawing the preview",
    generating_finals: "Illustrating your book",
    exporting_pdf: "Preparing your PDF",
    failed: "Work paused",
    deleting: "Removing this book",
  }[book.status];
  return (
    <section className="workshop">
      <div className="work-title">
        <div>
          <span className="kicker">{status}</span>
          <h1>{book.title}</h1>
          <p>
            {book.targetPageCount}{" "}
            {book.targetPageCount === 1 ? "page" : "pages"} ·{" "}
            {book.artStylePreset} · {book.language.toUpperCase()}
          </p>
        </div>
        {book.redraws !== undefined && (
          <div className="balance">
            <strong>
              {book.edition === "studio" ? "Studio" : "Storybook"}
            </strong>
            <span>{book.redraws} redraws left</span>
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
            Retry failed step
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
          <p>You can close this tab and come back from your library.</p>
        </div>
      )}
      {book.narration && book.edition !== "preview" && (
        <details className="manuscript card">
          <summary>Read the original manuscript</summary>
          <p>{book.narration}</p>
          <small>
            Page edits change your book and future PDFs. The original text stays
            here for reference.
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
