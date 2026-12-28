import Image from "next/image";
import Link from "next/link";
import { type Book, bookPath, scienceShelf, shelf } from "./books";
import { copy, type Locale } from "./copy";
import { scienceCopy } from "./science-copy";

function BookGrid({ lang, list }: { lang: Locale; list: Book[] }) {
  const t = copy[lang];
  return (
    <ul className="shelf">
      {list.map((book) => (
        <li key={book.slug}>
          <Link href={bookPath(lang, book)}>
            <span className="shelf-cover">
              <Image
                src={book.cover}
                alt={book.title}
                lang={book.lang}
                width={book.width}
                height={book.height}
                unoptimized
              />
            </span>
            <span className="shelf-note">
              {t.age(book.age)}
              {book.lang !== lang && ` · ${t.otherLanguage}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Shelf({ lang }: { lang: Locale }) {
  const t = copy[lang];
  const s = scienceCopy[lang];
  return (
    <div className="wrap">
      <div data-only="stories">
        <h2 className="flourish">{t.shelfTitle}</h2>
        <p className="lead">{t.shelfIntro}</p>
        <BookGrid lang={lang} list={shelf(lang)} />
      </div>
      <div data-only="science">
        <h2 className="flourish">{s.shelfTitle}</h2>
        <p className="lead">{s.shelfIntro}</p>
        <BookGrid lang={lang} list={scienceShelf(lang)} />
      </div>
    </div>
  );
}
