"use client";
import { Reader } from "@embota/ui/components/reader";
import { ArrowRight, Download } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { copy, type Locale } from "./copy";

import type { DandyStory } from "./stories";

const characters = [
  { id: "dandy", page: 16 },
  { id: "molly", page: 4 },
  { id: "baker", page: 14 },
  { id: "mayor", page: 14 },
] as const;

export function Cast({
  people,
  sheet,
  scene,
  views,
  page,
}: Pick<typeof copy.en, "people" | "sheet" | "scene" | "views"> & {
  page: string;
}) {
  const [selected, select] = useState<(typeof characters)[number]>(
    characters[0],
  );
  const [name, detail] = people[selected.id];
  return (
    <>
      <div className="tabs">
        {characters.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={selected === item}
            onClick={() => select(item)}
          >
            {people[item.id][0]}
          </button>
        ))}
      </div>
      <div className="comparison" data-person={selected.id}>
        <figure>
          <div className="reference">
            <Image
              src="/studio/cast.webp"
              width={2336}
              height={1752}
              alt={`${name} · ${views}`}
              unoptimized
            />
          </div>
          <figcaption>
            {sheet} · {views}
          </figcaption>
        </figure>
        <figure>
          <div className="scene">
            <Image
              src={`/books/dandy-mixed/${selected.page}.webp`}
              alt={`${name} · ${scene}`}
              width={1350}
              height={1044}
              unoptimized
            />
          </div>
          <figcaption>
            {scene} · {page} {selected.page}
          </figcaption>
        </figure>
      </div>
      <p aria-live="polite" className="detail">
        {detail}
      </p>
    </>
  );
}

export function Shelf({ lang, story }: { lang: Locale; story: DandyStory }) {
  const [book, setBook] = useState<"dandy" | "roque">("dandy");
  const t = copy[lang];
  const dandy = book === "dandy";
  const title = dandy ? t.dandy : "Roque y el Taller de las Llaves Aventureras";
  return (
    <div className="wrap">
      <h2 className="flourish">{t.shelfTitle}</h2>
      <div className="tabs">
        <button
          type="button"
          aria-pressed={dandy}
          onClick={() => setBook("dandy")}
        >
          Dandy · {lang === "es" ? "EN + ES" : "English"}
        </button>
        <button
          type="button"
          aria-pressed={!dandy}
          onClick={() => setBook("roque")}
        >
          Roque · Español
        </button>
      </div>
      <div className="sample">
        <Reader
          key={book}
          labels={t.controls}
          renderAside={(page) => {
            const scene = dandy ? story[page - 1] : undefined;
            return (
              <div className="blurb">
                <div aria-live="polite">
                  <h3 lang={dandy ? lang : "es"}>{scene?.title ?? title}</h3>
                  {scene ? (
                    <p className="narration">
                      {scene.text}
                      {scene.moral && `\n\n${scene.moral}`}
                    </p>
                  ) : (
                    <p>{dandy ? t.dandyBlurb : t.roqueBlurb}</p>
                  )}
                </div>
                {dandy && (
                  <>
                    <Link className="button dark" href={t.story}>
                      {t.read} <ArrowRight size={18} />
                    </Link>
                    <a
                      className="text-link"
                      href="/books/dandy-mixed/dandy.pdf"
                      download
                    >
                      <Download size={17} />
                      {t.pdf}
                    </a>
                  </>
                )}
              </div>
            );
          }}
          pages={Array.from({ length: dandy ? story.length + 1 : 3 }, (_, i) =>
            dandy
              ? `/books/dandy-mixed/${i}.webp`
              : `/books/roque-${i + 1}.webp`,
          ).map((src, i) => (
            <Image
              key={src}
              src={src}
              width={1350}
              height={dandy ? 1044 : 1012}
              unoptimized
              alt={
                title +
                " · " +
                (i ? `${t.controls.page} ${i}` : t.controls.cover)
              }
            />
          ))}
        />
      </div>
    </div>
  );
}
