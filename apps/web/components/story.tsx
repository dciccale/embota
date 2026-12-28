import { ArrowRight, Download } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { BookViewer } from "./book-viewer";
import { type Book, bookPath } from "./books";
import { copy, type Locale } from "./copy";
import { Brand, Language } from "./navigation";
import { scienceCopy } from "./science-copy";
import { ForceWorld } from "./world";

export function Story({ lang, book }: { lang: Locale; book: Book }) {
  const t = copy[lang];
  const s = scienceCopy[lang];
  const science = book.world === "science";
  const { title, folder, width, height, pages } = book;
  return (
    <>
      <ForceWorld world={book.world} />
      <header className="story-header">
        <Brand lang={lang} showSwitch switchTo={t.home} />
        <Language
          lang={lang}
          links={{ en: bookPath("en", book), es: bookPath("es", book) }}
        />
      </header>
      <main className="story">
        <div className="kicker">
          {t.age(book.age)} · {pages.length} {t.pages}
          {book.lang !== lang && ` · ${t.otherLanguage}`}
        </div>
        <h1 lang={book.lang}>{title}</h1>
        <p className="story-start">
          {book.idea && <strong>{t.idea} </strong>}
          <span lang={book.lang}>{book.idea ?? book.blurb}</span>
        </p>
        <BookViewer
          book={{ title, folder, width, height }}
          pageCount={pages.length}
          labels={t.controls}
          modes={t.modes}
        >
          {pages.map((scene, i) => (
            <section key={scene.text} id={`page-${i + 1}`}>
              <a
                href={`${folder}/${i + 1}.webp`}
                aria-label={`${t.enlarge} ${i + 1}`}
              >
                <Image
                  src={`${folder}/${i + 1}.webp`}
                  alt={scene.title ?? `${t.controls.page} ${i + 1}`}
                  width={width}
                  height={height}
                  unoptimized
                />
              </a>
              <div>
                <span className="kicker">
                  {t.controls.page} {i + 1}
                </span>
                <div lang={book.lang}>
                  {scene.title && <h2>{scene.title}</h2>}
                  <p>{scene.text}</p>
                  {scene.moral && <p className="moral">{scene.moral}</p>}
                  {scene.closing && <h2>{scene.closing}</h2>}
                </div>
              </div>
            </section>
          ))}
        </BookViewer>
        <div className="book-links">
          <a href={book.pdf} download>
            <Download size={16} />
            {t.pdf}
          </a>
          {book.aloudPdf && (
            <a href={book.aloudPdf} download>
              <Download size={16} />
              {t.aloudPdf}
            </a>
          )}
          <Link href={`${t.home}#stories`}>{science ? s.back : t.back}</Link>
        </div>
        <a
          className="button primary"
          href={science ? "/app/books/new" : "/app"}
        >
          {science ? s.create : t.create}
          <ArrowRight aria-hidden />
        </a>
      </main>
    </>
  );
}
