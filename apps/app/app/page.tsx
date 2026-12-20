"use client";
import { api } from "@embota/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Art, label, Studio, useAssets, useTask } from "@/components/studio";

function Card({
  book,
}: {
  book: FunctionReturnType<typeof api.books.list>["page"][number];
}) {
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
              {book.status === "draft" ? "Draft" : label(book.status)}
            </span>
          </div>
        )}
        <h3>{book.title}</h3>
        <p>
          {book.targetPageCount} pages · {book.language.toUpperCase()}
        </p>
      </Link>
      <div className="row">
        <Link className="edit-link" href={"/books/" + book._id}>
          {book.status === "ready"
            ? "Edit book"
            : book.status === "draft"
              ? "Continue writing"
              : book.status === "plan_ready"
                ? "Review with the team"
                : book.status === "preview_ready"
                  ? "View preview"
                  : label(book.status)}{" "}
          →
        </Link>
        {book.canDelete && (
          <button
            type="button"
            aria-label={"Delete " + book.title}
            disabled={busy || book.status === "deleting"}
            onClick={() => {
              if (
                confirm(
                  "Delete this book, including every page version and PDF?",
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
            {current?.personal ? "Your library" : "Shared library"} · Switch or
            manage →
          </Link>
          <h1>{current?.personal ? "My books" : current?.name}</h1>
        </div>
        <button
          className="primary"
          type="button"
          onClick={() => router.push("/books/new")}
        >
          <Plus size={18} /> New book
        </button>
      </div>
      {status === "LoadingFirstPage" ? (
        <p>Loading books…</p>
      ) : !results.length ? (
        <div className="empty">
          <h2>Start with a story.</h2>
          <p>
            Write for free, plan the pages and see your characters before you
            pay.
          </p>
          <Link className="button primary" href="/books/new">
            Create my first book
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
          More books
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
