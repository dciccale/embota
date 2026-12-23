"use client";
import { BookOpen, Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/language";
import type { Library } from "@/components/library";

export function LibraryHeading({
  library,
  children,
}: {
  library?: Library;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const path = library && `/library/${library.slug}`;
  return (
    <div className="row heading library-heading">
      <div>
        {library && !library.personal ? (
          <Link className="kicker" href={`${path}/settings`}>
            {t("Shared library")} · {t("People and settings")} →
          </Link>
        ) : (
          <span className="kicker">{t("Your library")}</span>
        )}
        <h1>{library && !library.personal ? library.name : t("My books")}</h1>
      </div>
      <div className="cluster">
        {children}
        <Link
          className="button primary"
          href={path ? `${path}/new` : "/books/new"}
        >
          <Plus size={18} /> {t("New book")}
        </Link>
      </div>
    </div>
  );
}

export function Shelf() {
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

export function BooksLoading() {
  return (
    <>
      <LibraryHeading />
      <Shelf />
    </>
  );
}
