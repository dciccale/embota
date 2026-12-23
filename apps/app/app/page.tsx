"use client";
import { api } from "@embota/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BookOpen, LoaderCircle, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { PackShop } from "@/components/billing";
import { useConfirmation } from "@/components/confirmation";
import { generationStage, stages } from "@/components/generation-stage";
import { useLanguage } from "@/components/language";
import { Art, Studio, useAssets, useTask } from "@/components/studio";

function Card({
  book,
}: {
  book: FunctionReturnType<typeof api.books.list>["page"][number];
}) {
  const { t, label } = useLanguage();
  const asset = useAssets(book._id, [book.coverKey]);
  const remove = useMutation(api.assets.remove);
  const ask = useConfirmation();
  const { notice, busy, run } = useTask();
  const stage = generationStage(book);
  const progress = stage && stages[stage];
  const statusLabel = label(book.status.replaceAll("_", " "));
  return (
    <article className="card library-book">
      <Link href={"/books/" + book._id}>
        <div className="library-cover">
          {book.coverKey ? (
            <Art image={asset(book.coverKey, "small")} alt={book.title} />
          ) : (
            <div
              className="library-art"
              style={
                progress
                  ? { backgroundImage: `url(/app/studio/${progress[0]}.webp)` }
                  : undefined
              }
            />
          )}
          {progress ? (
            <div className="library-activity" role="status">
              <span className="library-badge">
                <LoaderCircle size={17} aria-hidden="true" />
                {t(progress[1])}
              </span>
            </div>
          ) : (
            !book.coverKey && (
              <span className="library-badge">{statusLabel}</span>
            )
          )}
        </div>
        <h3>{book.title}</h3>
        <p>
          {book.targetPageCount}{" "}
          {book.targetPageCount === 1 ? t("page") : t("pages")} ·{" "}
          {book.language.toUpperCase()}
        </p>
      </Link>
      <div className="row">
        <Link className="edit-link" href={"/books/" + book._id}>
          {progress
            ? t("View progress")
            : book.status === "ready"
              ? t("Edit book")
              : book.status === "draft"
                ? t("Continue writing")
                : book.status === "plan_ready"
                  ? t("Review with the team")
                  : book.status === "preview_ready"
                    ? t("View preview")
                    : statusLabel}{" "}
          →
        </Link>
        {book.canDelete && !progress && book.status !== "deleting" && (
          <button
            type="button"
            aria-label={t("Delete ") + book.title}
            disabled={busy}
            onClick={async () => {
              const accepted = await ask({
                title: t("Delete this book?"),
                description: (
                  <>
                    <p>
                      <strong>“{book.title}”</strong>{" "}
                      {t(
                        "and all its artwork, page versions and PDFs will be permanently removed from this library.",
                      )}
                    </p>
                    {book.edition === "preview" && (
                      <p>
                        {t(
                          "Deleting this book won’t restore the free preview.",
                        )}
                      </p>
                    )}
                    <p>{t("This can’t be undone.")}</p>
                  </>
                ),
                cancel: t("Keep book"),
                accept: t("Delete book"),
                tone: "delete",
              });
              if (accepted) await run(() => remove({ bookId: book._id }));
            }}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
      {notice}
    </article>
  );
}
function LibraryHeading({ sharedName }: { sharedName?: string }) {
  const { t } = useLanguage();
  return (
    <div className="row heading">
      <div>
        <Link className="kicker" href="/workspaces">
          {sharedName ? t("Shared library") : t("Your library")}{" "}
          {t("· Switch or manage →")}
        </Link>
        <h1>{sharedName ?? t("My books")}</h1>
      </div>
      <Link className="button primary" href="/books/new">
        <Plus size={18} /> {t("New book")}
      </Link>
    </div>
  );
}

function BooksLoading() {
  const { t } = useLanguage();
  return (
    <div
      className="grid loading-shelf"
      role="status"
      aria-label={t("Loading books")}
    >
      {["sage", "honey", "peach", "sky"].map((color) => (
        <div className="card" key={color} aria-hidden="true">
          <div className={`library-cover skeleton ${color}`}>
            <BookOpen size={44} strokeWidth={1.4} />
          </div>
          <div className="skeleton book-title-line" />
          <div className="skeleton book-meta-line" />
        </div>
      ))}
    </div>
  );
}

function Library() {
  const { t } = useLanguage();
  const current = useQuery(api.workspaces.current, {});
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.list,
    {},
    { initialNumItems: 12 },
  );
  return (
    <>
      <LibraryHeading
        sharedName={current?.personal ? undefined : current?.name}
      />
      {current && <PackShop />}
      {status === "LoadingFirstPage" ? (
        <BooksLoading />
      ) : !results.length ? (
        <div className="empty">
          <h2>{t("Start with a story.")}</h2>
          <p>
            {t(
              "Write for free, plan the pages and see your characters before you pay.",
            )}
          </p>
          <Link className="button primary" href="/books/new">
            {t("Create my first book")}
          </Link>
        </div>
      ) : (
        <div className="grid">
          {results.map((book) => (
            <Card key={book._id} book={book} />
          ))}
        </div>
      )}
      {status === "CanLoadMore" && (
        <button type="button" onClick={() => loadMore(12)}>
          {t("More books")}
        </button>
      )}
    </>
  );
}
export default function Home() {
  return (
    <Studio
      fallback={
        <>
          <LibraryHeading />
          <BooksLoading />
        </>
      }
    >
      <Library />
    </Studio>
  );
}
