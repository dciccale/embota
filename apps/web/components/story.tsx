import { Download } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { copy, type Locale } from "./copy";
import { Brand, Language } from "./navigation";
import { stories } from "./stories";

export function Story({ lang }: { lang: Locale }) {
  const t = copy[lang];
  const story = stories[lang];
  return (
    <>
      <header className="story-header">
        <Brand lang={lang} />
        <Language lang={lang} page="story" />
      </header>
      <main className="story">
        <div className="kicker">
          {t.aloud} · {story.length} {t.pages}
        </div>
        <h1>{t.dandy}</h1>
        <div className="book-links">
          <a href="/books/dandy-mixed/dandy.pdf" download>
            <Download size={16} />
            {t.pdf}
          </a>
          <a href="/books/dandy-mixed/read-aloud.pdf" download>
            <Download size={16} />
            {t.aloudPdf}
          </a>
        </div>
        {lang === "es" && (
          <p className="note">
            Las ilustraciones conservan los textos en inglés.
          </p>
        )}
        {story.map((scene, i) => (
          <section key={scene.title} id={`page-${i + 1}`}>
            <a
              href={`/books/dandy-mixed/${i + 1}.webp`}
              aria-label={`${t.enlarge} ${i + 1}, ${scene.title}`}
            >
              <Image
                src={`/books/dandy-mixed/${i + 1}.webp`}
                alt={scene.title}
                width={1350}
                height={1044}
                unoptimized
                loading={i ? "lazy" : "eager"}
              />
            </a>
            <div>
              <span className="kicker">
                {t.controls.page} {i + 1}
              </span>
              <h2>{scene.title}</h2>
              <p>{scene.text}</p>
              {scene.moral && <p className="moral">{scene.moral}</p>}
              {scene.closing && <h2>{scene.closing}</h2>}
            </div>
          </section>
        ))}
        <div className="book-links">
          <a href="#page-1">{t.again}</a>
          <Link href={`${t.home}#stories`}>{t.back}</Link>
        </div>
      </main>
    </>
  );
}
