import examples from "./books.json";
import { copy, type Locale } from "./copy";
import scienceExamples from "./science-books.json";
import { stories } from "./stories";
import type { World } from "./world";

type Scene = {
  text: string;
  title?: string;
  moral?: string;
  closing?: string;
};
export type Book = {
  slug: string;
  world: World;
  lang: Locale;
  title: string;
  age: number;
  // The size of each page picture.
  width: number;
  height: number;
  // The words that the book started from, or a short summary of the story.
  idea?: string;
  blurb?: string;
  // The folder has the cover in 0.webp, then one picture for each page.
  folder: string;
  cover: string;
  pdf: string;
  aloudPdf?: string;
  pages: Scene[];
};

const toBook =
  (world: World) =>
  ({
    pages,
    lang,
    ...book
  }: (typeof examples)[number] | (typeof scienceExamples)[number]): Book => ({
    ...book,
    world,
    lang: lang === "es" ? "es" : "en",
    folder: `/books/${book.slug}`,
    cover: `/books/${book.slug}/cover.webp`,
    pdf: `/books/${book.slug}/${book.slug}.pdf`,
    pages: pages.map((page) =>
      typeof page === "string" ? { text: page } : page,
    ),
  });

export const storyBooks: Book[] = examples.map(toBook("stories"));
export const scienceBooks: Book[] = scienceExamples.map(toBook("science"));
export const books: Book[] = [...storyBooks, ...scienceBooks];

export function dandy(lang: Locale): Book {
  const { dandy: title, dandyBlurb: blurb, dandyAssets: folder } = copy[lang];
  return {
    slug: "dandy",
    world: "stories",
    lang,
    title,
    blurb,
    age: 5,
    width: 1350,
    height: 1044,
    folder,
    cover: `${folder}/0.webp`,
    pdf: `${folder}/dandy.pdf`,
    aloudPdf: `${folder}/read-aloud.pdf`,
    pages: stories[lang],
  };
}

export function bookPath(lang: Locale, { slug }: Pick<Book, "slug">) {
  if (slug === "dandy") return copy[lang].story;
  return `${lang === "es" ? "/es" : ""}/books/${slug}`;
}

export function scienceSample(lang: Locale) {
  return bookPath(lang, {
    slug: lang === "es" ? "virus-y-fiebre" : "why-does-ice-bob",
  });
}

// Books in the reader's language come first.
export function shelf(lang: Locale) {
  return [
    dandy(lang),
    ...storyBooks.filter((book) => book.lang === lang),
    ...storyBooks.filter((book) => book.lang !== lang),
  ];
}

export function scienceShelf(lang: Locale) {
  return [
    ...scienceBooks.filter((book) => book.lang === lang),
    ...scienceBooks.filter((book) => book.lang !== lang),
  ];
}
