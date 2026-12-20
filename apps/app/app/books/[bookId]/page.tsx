"use client";
import { api } from "@embota/backend/api";
import { compositionLabels } from "@embota/story-engine";
import { useMutation, useQuery } from "convex/react";
import { useParams } from "next/navigation";
import { Billing } from "@/components/billing";
import { Board } from "@/components/board";
import { Characters } from "@/components/characters";
import { Spreads } from "@/components/spreads";
import { label, money, Studio, useTask } from "@/components/studio";

function Book() {
  const { bookId } = useParams<{ bookId: string }>();
  const story = useQuery(api.books.get, { bookId });
  const run = useMutation(api.books.run),
    task = useTask();
  if (!story)
    return (
      <p>{story === undefined ? "Opening your book…" : "Book unavailable."}</p>
    );
  const { book, pages } = story;
  const step =
    book.status === "awaiting_character_approval" ||
    book.status === "generating_bible"
      ? "02 / Characters & style"
      : book.status.includes("storyboard")
        ? "03 / Storyboard"
        : "04 / Book studio";
  return (
    <>
      <div className="heading">
        <span className="kicker">{step}</span>
        <h2>{book.title}</h2>
        <p>
          {label(book.status)} · {book.targetPageCount} pages ·{" "}
          {book.language.toUpperCase()} ·{" "}
          {compositionLabels[book.composition ?? "auto"]}
          {!book.edition && <> · Est. {money(book.totalCostMicros)}</>}
        </p>
      </div>
      {book.edition && <Billing story={story} />}
      {book.narration && (
        <details className="manuscript card">
          <summary>
            {book.keepNarration ? "Your narration" : "Read the full manuscript"}
          </summary>
          <p>{book.narration}</p>
          <small>
            The manuscript stays as written when you edit the illustrated pages.
          </small>
        </details>
      )}
      {book.status === "draft" ||
      book.status === "preview_ready" ? null : book.status === "failed" ? (
        <div className="card">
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
      ) : book.status === "awaiting_character_approval" ? (
        <Characters {...story} />
      ) : book.status === "awaiting_storyboard_approval" ? (
        <Board story={story} />
      ) : pages.length ? (
        <Spreads {...story} />
      ) : (
        <p role="status">Work continues if you close this tab.</p>
      )}
    </>
  );
}
export default function Page() {
  return (
    <Studio>
      <Book />
    </Studio>
  );
}
