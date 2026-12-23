"use client";
import Image from "next/image";
import { useState } from "react";
import { copy, type Locale } from "./copy";

const characters = [
  { id: "dandy", page: 16 },
  { id: "molly", page: 4 },
  { id: "baker", page: 14 },
  { id: "mayor", page: 14 },
] as const;

export function Cast({ lang }: { lang: Locale }) {
  const { people, sheet, scene, views, controls, dandyAssets } = copy[lang];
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
              src={`${dandyAssets}/${selected.page}.webp`}
              alt={`${name} · ${scene}`}
              width={1350}
              height={1044}
              unoptimized
            />
          </div>
          <figcaption>
            {scene} · {controls.page} {selected.page}
          </figcaption>
        </figure>
      </div>
      <p aria-live="polite" className="detail">
        {detail}
      </p>
    </>
  );
}
