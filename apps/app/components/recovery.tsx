"use client";
import { api } from "@embota/backend/api";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useLanguage } from "@/components/language";
import { CharacterFields } from "./characters";
import { type Story, useTask } from "./studio";

type Retry = Extract<
  FunctionArgs<typeof api.books.run>["action"],
  { kind: "retry" }
>;
type Change = NonNullable<Retry["changes"]>[number];

export function Recovery({ story }: { story: Story }) {
  const { t, label } = useLanguage();
  const { book, characters, pages } = story;
  const act = useMutation(api.books.run);
  const { run, busy, notice } = useTask();
  const pictures = book.failedPictures ?? [];
  function changes(form: FormData) {
    const read = (name: string) => String(form.get(name) ?? "");
    return pictures.flatMap((picture): Change[] => {
      if (picture.kind === "sheet")
        return [
          {
            kind: picture.kind,
            characters: characters.map((c) => ({
              slug: c.slug,
              description: read(c.slug),
              artNote: read(`note:${c.slug}`),
              removePhoto: form.has(`remove:${c.slug}`),
            })),
          },
        ];
      if (picture.kind === "cover")
        return [
          {
            kind: picture.kind,
            title: read("title"),
            imageryPrompt: read("cover"),
          },
        ];
      return [
        {
          ...picture,
          imageryPrompts: form.getAll(`scene:${picture.pageId}`).map(String),
        },
      ];
    });
  }
  return (
    <form
      className="card stack narrow"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        run(() =>
          act({
            bookId: book._id,
            action: { kind: "retry", changes: changes(form) },
          }),
        );
      }}
    >
      <p className="error">{label(book.errorMessage ?? "")}</p>
      {pictures.map((picture) => {
        if (picture.kind === "sheet")
          return (
            <section className="stack" key={picture.kind}>
              <h2>{t("Character reference sheet")}</h2>
              <CharacterFields
                story={story}
                disabled={busy}
                removable
                run={run}
              />
            </section>
          );
        if (picture.kind === "cover")
          return (
            <section className="stack" key={picture.kind}>
              <h2>{t("Cover")}</h2>
              <label>
                {t("Title")}
                <input
                  name="title"
                  defaultValue={book.coverSpec?.title}
                  maxLength={140}
                  required
                />
              </label>
              <label>
                {t("Illustration notes")}
                <textarea
                  name="cover"
                  rows={4}
                  defaultValue={book.coverSpec?.imageryPrompt}
                  maxLength={1000}
                  required
                />
              </label>
            </section>
          );
        const page = pages.find((p) => p._id === picture.pageId);
        return page ? (
          <section className="stack" key={page._id}>
            <h2>
              {t("Page")} {page.pageNumber}
            </h2>
            {page.vignettes.map((panel, i) => (
              <div key={panel.vignetteId}>
                {panel.bubbleText && <p>“{panel.bubbleText}”</p>}
                <label>
                  {t("Illustration notes")}
                  {page.vignettes.length > 1 && ` · ${t("Panel")} ${i + 1}`}
                  <textarea
                    name={`scene:${page._id}`}
                    rows={4}
                    defaultValue={panel.imageryPrompt}
                    maxLength={1000}
                    required
                  />
                </label>
              </div>
            ))}
          </section>
        ) : null;
      })}
      {pictures.length > 0 && (
        <small>
          {t(
            "Illustration services can refuse real people, photos of children, famous characters or violent scenes. Trying again has no extra cost.",
          )}
        </small>
      )}
      {notice}
      <button type="submit" className="primary" disabled={busy}>
        {t("Try again")}
      </button>
    </form>
  );
}
