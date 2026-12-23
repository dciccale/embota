import Image from "next/image";
import Link from "next/link";
import { bookPath, shelf } from "./books";
import { copy, type Locale } from "./copy";

export function Shelf({ lang }: { lang: Locale }) {
  const t = copy[lang];
  return (
    <div className="wrap">
      <h2 className="flourish">{t.shelfTitle}</h2>
      <p className="lead">{t.shelfIntro}</p>
      <ul className="shelf">
        {shelf(lang).map((book) => (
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
    </div>
  );
}
