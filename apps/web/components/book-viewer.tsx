"use client";
import {
  BookReader,
  type BookReaderLabels,
} from "@embota/ui/components/book-reader";
import { BookOpen, ScrollText } from "lucide-react";
import Image from "next/image";
import { type ReactNode, useState } from "react";
import type { Book } from "./books";

/** Show the book with pages that turn, or the pictures next to the full text. */
export function BookViewer({
  book: { title, folder, width, height },
  pageCount,
  labels,
  modes,
  children,
}: {
  book: Pick<Book, "title" | "folder" | "width" | "height">;
  pageCount: number;
  labels: BookReaderLabels;
  modes: { book: string; text: string };
  children: ReactNode;
}) {
  const [mode, show] = useState<"book" | "text">("book");
  return (
    <>
      <div className="tabs">
        <button
          type="button"
          aria-pressed={mode === "book"}
          onClick={() => show("book")}
        >
          <BookOpen size={17} aria-hidden />
          {modes.book}
        </button>
        <button
          type="button"
          aria-pressed={mode === "text"}
          onClick={() => show("text")}
        >
          <ScrollText size={17} aria-hidden />
          {modes.text}
        </button>
      </div>
      {mode === "book" && (
        <BookReader
          title={title}
          labels={labels}
          ratio={width / height}
          hasCover
          pages={Array.from({ length: pageCount + 1 }, (_, i) => ({
            id: String(i),
            content: (
              <Image
                src={`${folder}/${i}.webp`}
                alt={`${title} · ${i ? `${labels.page} ${i}` : labels.cover}`}
                width={width}
                height={height}
                loading="eager"
                draggable={false}
                unoptimized
              />
            ),
          }))}
        />
      )}
      {/* The text stays in the page for search engines. */}
      <div hidden={mode !== "text"}>{children}</div>
    </>
  );
}
