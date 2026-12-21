"use client";
import { api } from "@embota/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/language";
import { Art, Studio, useAssets, useTask } from "@/components/studio";

function Card({
  book,
}: {
  book: FunctionReturnType<typeof api.books.list>["page"][number];
}) {
  const { t, label } = useLanguage();
  const urls = useAssets(book._id, [book.coverKey]);
  const remove = useMutation(api.assets.remove);
  const { notice, busy, run } = useTask();
  return (
    <article className="card library-book">
      <Link href={"/books/" + book._id}>
        {book.coverKey ? (
          <Art url={urls[book.coverKey]} alt={book.title} />
        ) : (
          <div className="library-art">
            <span>
              {book.status === "draft"
                ? t("Draft")
                : label(book.status.replaceAll("_", " "))}
            </span>
          </div>
        )}
        <h3>{book.title}</h3>
        <p>
          {book.targetPageCount} {t("pages ·")} {book.language.toUpperCase()}
        </p>
      </Link>
      <div className="row">
        <Link className="edit-link" href={"/books/" + book._id}>
          {book.status === "ready"
            ? t("Edit book")
            : book.status === "draft"
              ? t("Continue writing")
              : book.status === "plan_ready"
                ? t("Review with the team")
                : book.status === "preview_ready"
                  ? t("View preview")
                  : label(book.status.replaceAll("_", " "))}{" "}
          →
        </Link>
        {book.canDelete && (
          <button
            type="button"
            aria-label={t("Delete ") + book.title}
            disabled={busy || book.status === "deleting"}
            onClick={() => {
              if (
                confirm(
                  t("Delete this book, including every page version and PDF?"),
                )
              )
                run(() => remove({ bookId: book._id }));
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
function Library() {
  const { t } = useLanguage();
  const current = useQuery(api.workspaces.current, {});
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.list,
    {},
    { initialNumItems: 12 },
  );
  const router = useRouter();
  return (
    <>
      <div className="row heading">
        <div>
          <Link className="kicker" href="/workspaces">
            {current?.personal ? t("Your library") : t("Shared library")}{" "}
            {t("· Switch or manage →")}
          </Link>
          <h1>{current?.personal ? t("My books") : current?.name}</h1>
        </div>
        <button
          className="primary"
          type="button"
          onClick={() => router.push("/books/new")}
        >
          <Plus size={18} /> {t("New book")}
        </button>
      </div>
      {status === "LoadingFirstPage" ? (
        <p>{t("Loading books…")}</p>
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
    <Studio>
      <Library />
    </Studio>
  );
}
