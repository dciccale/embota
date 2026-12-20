import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { BookOpen, Download } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import outline from "../../../../../examples/dandy-the-dragon/outline.json";

export const metadata = { title: `${outline.title} · Embota` };

export default async function Dandy() {
  const narration = await readFile(
    join(process.cwd(), "../../examples/dandy-the-dragon/narration.txt"),
    "utf8",
  );
  const [story, moral] = narration.split("**Moral:**");
  const scenes = Array.from(
    (story ?? "").matchAll(
      /\*\*Scene (\d+): (.+?)\*\*\s*([\s\S]*?)(?=\*\*Scene |$)/g,
    ),
  );
  if (!moral || scenes.length !== outline.pages.length)
    throw Error("Incomplete Dandy narration");
  return (
    <>
      <header>
        <Link className="brand" href="/">
          <BookOpen />
          embota
        </Link>
        <a className="button primary" href="/books/dandy/download" download>
          <Download size={16} />
          Download PDF
        </a>
      </header>
      <main className="story">
        <div className="kicker">A read-aloud story · {scenes.length} pages</div>
        <h1>{outline.title}</h1>
        <div className="book-links">
          <Link href="/books/dandy/mixed">
            Read the new illustrated edition
          </Link>
        </div>
        {outline.pages.map(({ pageNumber, vignettes }, i) => {
          const scene = scenes[i];
          if (!scene || Number(scene[1]) !== pageNumber)
            throw Error("Dandy scene order does not match the illustrations");
          return (
            <section key={pageNumber} id={`page-${pageNumber}`}>
              <Image
                src={`/books/dandy-${pageNumber}.webp`}
                alt={vignettes.map((v) => v.bubbleText).join(" ")}
                width={1350}
                height={900}
                priority={!i}
                unoptimized
              />
              <div>
                <span className="kicker">Page {pageNumber}</span>
                <h2>{scene[2]}</h2>
                <p>{scene[3]?.trim().replaceAll("*", "")}</p>
              </div>
            </section>
          );
        })}
        <p className="moral">{moral.trim()}</p>
        <div className="book-links">
          <a href="#page-1">Read again</a>
          <Link href="/">Back to Embota</Link>
        </div>
      </main>
    </>
  );
}
