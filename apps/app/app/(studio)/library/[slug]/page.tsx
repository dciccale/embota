"use client";
import { api } from "@embota/backend/api";
import { worldOf } from "@embota/worlds";
import { useConvex, useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { LoaderCircle, Trash2 } from "lucide-react";
import Link from "next/link";
import { PackShop } from "@/components/billing";
import {
  BooksLoading,
  LibraryHeading,
  Shelf,
} from "@/components/books-loading";
import { useConfirmation } from "@/components/confirmation";
import { generationStage, stages } from "@/components/generation-stage";
import { useLanguage } from "@/components/language";
import { type Library, LibraryPage } from "@/components/library";
import { MoveBook } from "@/components/move-book";
import { scienceActivity } from "@/components/science/activity";
import { Art, useAssets, useTask } from "@/components/studio";
import { useWorld } from "@/components/world";

function Card({
  book,
  library,
}: {
  library: Library;
  book: FunctionReturnType<typeof api.books.list>["page"][number];
}) {
  const { t, label } = useLanguage();
  const convex = useConvex();
  const asset = useAssets(book._id, [book.coverKey]);
  const remove = useMutation(api.assets.remove);
  const ask = useConfirmation();
  const { notice, busy, run } = useTask();
  const science = worldOf(book) === "science";
  const stage = generationStage(book);
  const progress = science
    ? scienceActivity(book.status)
    : stage && stages[stage];
  const animal = progress?.[0] ?? (science ? "otter" : undefined);
  const statusLabel = label(book.status.replaceAll("_", " "));
  const href = `/books/${book._id}`;
  // Keep the shelf balance available and fetch the book as the route opens.
  function openBook() {
    convex.prewarmQuery({ query: api.billing.options, args: {} });
    convex.prewarmQuery({ query: api.books.get, args: { bookId: book._id } });
  }
  return (
    <article className="card library-book">
      <Link href={href} onNavigate={openBook}>
        <div className="library-cover">
          {book.coverKey ? (
            <Art image={asset(book.coverKey, "small")} alt={book.title} />
          ) : (
            <div
              className="library-art"
              style={
                animal
                  ? { backgroundImage: `url(/app/studio/${animal}.webp)` }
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
        <Link className="edit-link" href={href} onNavigate={openBook}>
          {!book.canEdit
            ? t("Read book")
            : progress
              ? t("View progress")
              : book.status === "ready"
                ? t("Edit book")
                : book.status === "draft"
                  ? science
                    ? t("Finish checkout")
                    : t("Continue writing")
                  : book.status === "plan_ready"
                    ? t("Review with the team")
                    : book.status === "preview_ready"
                      ? t("View preview")
                      : statusLabel}{" "}
          →
        </Link>
        <div className="row compact">
          {book.canMove && <MoveBook book={book} library={library} />}
          {book.canDelete && !progress && book.status !== "deleting" && (
            <button
              type="button"
              className="icon-btn"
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
      </div>
      {notice}
    </article>
  );
}
function Books({ library }: { library: Library }) {
  const { t } = useLanguage();
  const { world } = useWorld();
  const science = world === "science";
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.list,
    { workspaceId: library.workspaceId, world },
    { initialNumItems: 12 },
  );
  return (
    <>
      <LibraryHeading library={library}>
        <PackShop />
      </LibraryHeading>
      {status === "LoadingFirstPage" ? (
        <Shelf />
      ) : !results.length ? (
        <div className="empty">
          <h2>
            {science ? t("Start with a question.") : t("Start with a story.")}
          </h2>
          <p>
            {science
              ? t(
                  "Your child asks. The team reads, checks the facts and makes a book that explains the answer.",
                )
              : t(
                  "Write for free, plan the pages and see your characters before you pay.",
                )}
          </p>
          <Link
            className="button primary"
            href={`/library/${library.slug}/new`}
          >
            {t("Create my first book")}
          </Link>
        </div>
      ) : (
        <div className="grid">
          {results.map((book) => (
            <Card key={book._id} book={book} library={library} />
          ))}
        </div>
      )}
      {status === "CanLoadMore" && (
        <button
          className="more-books"
          type="button"
          onClick={() => loadMore(12)}
        >
          {t("More books")}
        </button>
      )}
    </>
  );
}
export default function Page() {
  return (
    <LibraryPage fallback={<BooksLoading />}>
      {(library) => <Books library={library} />}
    </LibraryPage>
  );
}
