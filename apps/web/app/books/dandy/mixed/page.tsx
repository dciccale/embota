import { BookOpen, Download } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import story from "./story.json";

const title = "Dandy the Dragon’s Big, Growly Tummy";
export const metadata = { title: `${title} · Illustrated edition · Embota` };

export default function MixedDandy() {
  return (
    <>
      <header>
        <Link className="brand" href="/">
          <BookOpen />
          embota
        </Link>
        <a
          className="button primary"
          href="/books/dandy-mixed/dandy.pdf"
          download
        >
          <Download size={16} />
          Illustrated PDF
        </a>
      </header>
      <main className="story">
        <div className="kicker">Read aloud · {story.length} pages</div>
        <h1>{title}</h1>
        <div className="book-links">
          <Link href="/books/dandy">Original edition</Link>
          <a href="/books/dandy-mixed/read-aloud.pdf" download>
            Read-aloud PDF
          </a>
        </div>
        {story.map((scene, i) => (
          <section key={scene.title} id={`page-${i + 1}`}>
            <a
              href={`/books/dandy-mixed/${i + 1}.webp`}
              aria-label={`Enlarge page ${i + 1}, ${scene.title}`}
            >
              <Image
                src={`/books/dandy-mixed/${i + 1}.webp`}
                alt={scene.title}
                width={1350}
                height={1044}
                priority={!i}
                unoptimized
              />
            </a>
            <div>
              <span className="kicker">Page {i + 1}</span>
              <h2>{scene.title}</h2>
              <p>{scene.text}</p>
              {scene.moral && <p className="moral">{scene.moral}</p>}
              {scene.closing && <h2>{scene.closing}</h2>}
            </div>
          </section>
        ))}
        <div className="book-links">
          <a href="#page-1">Read again</a>
          <Link href="/">Back to Embota</Link>
        </div>
      </main>
    </>
  );
}
