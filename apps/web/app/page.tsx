"use client";
import { Reader } from "@embota/ui/components/reader";
import { ArrowUpRight, BookOpen, Star } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

const samples = [
  {
    id: "roque",
    title: "Roque y el Taller de las Llaves Aventureras",
    count: 3,
    lang: "Español",
  },
  { id: "dandy", title: "Dandy the Dragon", count: 8, lang: "English" },
];
export default function Home() {
  const [sample, select] = useState(samples[0]);
  if (!sample) return null;
  return (
    <>
      <header>
        <span className="brand">
          <BookOpen size={34} />
          embota
        </span>
        <nav>
          <a href="/app/sign-in">Sign in</a>
          <a className="button primary" href="/app/sign-up">
            Get started <ArrowUpRight size={16} />
          </a>
        </nav>
      </header>
      <main>
        <section className="hero">
          <div className="intro">
            <span className="kicker">The picture book studio</span>
            <h1>
              Small readers.
              <br />
              <em>Big adventures.</em>
            </h1>
            <p>
              Turn a bedtime idea into an illustrated book. Choose the
              characters, shape each scene and bring the story home as a PDF.
            </p>
            <a href="/app" className="button primary">
              Create a book <ArrowUpRight size={19} />
            </a>
          </div>
          <div className="samples">
            <Star className="spark" fill="currentColor" size={40} />
            <div className="tabs">
              {samples.map((s) => (
                <button
                  type="button"
                  aria-pressed={sample.id === s.id}
                  key={s.id}
                  onClick={() => select(s)}
                >
                  {s.id === "roque" ? "Roque" : "Dandy"} · {s.lang}
                </button>
              ))}
            </div>
            <Reader
              key={sample.id}
              pages={Array.from(
                { length: sample.count },
                (_, i) => "/books/" + sample.id + "-" + (i + 1) + ".webp",
              ).map((src, i) => (
                <Image
                  key={src}
                  src={src}
                  alt={sample.title + (i ? ", page " + i : ", cover")}
                  width={1350}
                  height={1012}
                  unoptimized
                  priority={!i}
                />
              ))}
            />
            <small>
              {sample.title} ·{" "}
              {sample.id === "roque" ? "Preview" : "Sample book"}
            </small>
          </div>
        </section>
        <section className="steps">
          {[
            [
              "Start with a story",
              "Bring your own words or describe an idea. Pick the language, reader age and illustration style.",
            ],
            [
              "Meet your cast",
              "Review the character sheet and change the details before illustrating the book.",
            ],
            [
              "Make it yours",
              "Adjust dialogue, fix one illustration or return to an earlier version. Download the finished book.",
            ],
          ].map(([title, desc], i) => (
            <article key={title}>
              <span className="kicker">0{i + 1}</span>
              <h3>{title}</h3>
              <p>{desc}</p>
            </article>
          ))}
        </section>
      </main>
      <footer>
        <span>© Embota</span>
        <a href="/app">My books ↗</a>
      </footer>
    </>
  );
}
