"use client";
import { BookOpen, Plus, Settings } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/language";
import type { Library } from "@/components/library";
import { useWorld } from "@/components/world";

export function LibraryHeading({
  library,
  children,
}: {
  library?: Library;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const { world } = useWorld();
  const path = library && `/library/${library.slug}`;
  const shared = library && !library.personal;
  return (
    <div className="row heading library-heading">
      <div>
        <span className="kicker">
          {shared ? t("Shared library") : t("Your library")}
        </span>
        <div className="library-title">
          <h1>
            {shared
              ? library.name
              : world === "science"
                ? t("My science books")
                : t("My books")}
          </h1>
          {shared && (
            <Link
              className="button icon-btn"
              href={`${path}/settings`}
              aria-label={t("People and settings")}
              title={t("People and settings")}
            >
              <Settings size={20} aria-hidden="true" />
            </Link>
          )}
        </div>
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
