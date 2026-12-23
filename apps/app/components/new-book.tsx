"use client";
import { api } from "@embota/backend/api";
import { offers, price, sample } from "@embota/backend/catalog";
import { useConvexAuth, useQuery } from "convex/react";
import { ArrowRight, BookOpen, Check, LockKeyhole } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { EditorForm } from "./editor-form";
import { useLanguage } from "./language";
import type { Library } from "./library";
import { MiniForm } from "./mini-form";
import { OpeningBook } from "./opening-book";
import "./new-book.css";

export function NewBook({
  library,
  initialMini = false,
}: {
  library?: Library;
  initialMini?: boolean;
}) {
  const { lang, t } = useLanguage();
  const es = lang === "es";
  const { isAuthenticated, isLoading } = useConvexAuth();
  const billing = useQuery(api.billing.options, isAuthenticated ? {} : "skip");
  const [mini, setMini] = useState(initialMini);
  const choices = [
    {
      mini: false,
      art: "fox",
      title: es ? "Crear con el editor" : "Create in the editor",
      cost: es ? "Borrador gratis" : "Free draft",
      text: es
        ? "Parte de una idea o de tu propio texto. Tú decides cómo queda cada página."
        : "Start with an idea or your own words. You decide what goes on each page.",
    },
    {
      mini: true,
      art: "bear",
      title: es ? "Que lo haga Embota" : "Let Embota make it",
      cost: `Mini · ${price("mini", lang)}`,
      text: es
        ? `Responde a cinco preguntas y crearemos la portada y ${offers.mini.pages} páginas ilustradas.`
        : `Answer five questions and we’ll create the cover and ${offers.mini.pages} illustrated pages.`,
    },
  ];
  return (
    <section className="new-book">
      <div className="book-start-title">
        <span className="kicker">{t("New book")}</span>
        <h1 id="book-path">
          {es
            ? "¿Cómo quieres crear tu cuento?"
            : "How would you like to make your book?"}
        </h1>
      </div>
      <fieldset className="book-paths" aria-labelledby="book-path">
        {choices.map((choice) => (
          <button
            key={choice.art}
            type="button"
            aria-pressed={choice.mini === mini}
            aria-controls={choice.mini ? "mini-form" : "editor-form"}
            onClick={() => setMini(choice.mini)}
          >
            <Image
              src={`/app/studio/${choice.art}.webp`}
              alt=""
              width={100}
              height={100}
              unoptimized
            />
            <span>
              <strong>{choice.title}</strong>
              <b>{choice.cost}</b>
              <small>{choice.text}</small>
            </span>
            <span className="book-path-check">
              {choice.mini === mini && <Check size={16} strokeWidth={3} />}
            </span>
          </button>
        ))}
      </fieldset>
      <div className="book-start-body">
        <aside className="book-guide" data-editor={!mini}>
          <Image
            src="/app/studio/reading.webp"
            alt=""
            width={1536}
            height={1024}
            unoptimized
          />
          {!mini && (
            <Link className="button" href="/sample">
              <BookOpen size={18} />{" "}
              {es ? "Probar el editor con Dandy" : "Try the editor with Dandy"}
            </Link>
          )}
          {mini ? (
            <>
              <h2>{es ? "Tu Mini incluye" : "Your Mini includes"}</h2>
              <ul>
                <li>
                  <Check />
                  {es
                    ? `Portada y ${offers.mini.pages} páginas en PDF para imprimir en casa`
                    : `A cover and ${offers.mini.pages} pages in a PDF to print at home`}
                </li>
                <li>
                  <Check />
                  {es
                    ? `Texto editable y ${offers.mini.redraws} redibujo al recibirlo`
                    : `Text edits and ${offers.mini.redraws} redraw after delivery`}
                </li>
                <li>
                  <LockKeyhole />
                  {es
                    ? "Se guarda en tu biblioteca personal"
                    : "Saved in your personal library"}
                </li>
              </ul>
            </>
          ) : (
            <div>
              <h2>{es ? "Empieza gratis" : "Start for free"}</h2>
              <p>
                {billing?.used || billing?.enabled === false
                  ? t("You can edit and preview the text as often as you like.")
                  : es
                    ? `Puedes probar hasta ${sample.pages} páginas ilustradas gratis, una vez por cuenta verificada.`
                    : `Try up to ${sample.pages} illustrated pages free, once per verified account.`}
              </p>
              {billing?.enabled !== false && (
                <p>
                  {es
                    ? `Para ilustrar el cuento completo, elige después Plus (${price("plus", lang)}) o Pro (${price("pro", lang)}).`
                    : `For the fully illustrated book, choose Plus (${price("plus", lang)}) or Pro (${price("pro", lang)}) later.`}
                </p>
              )}
            </div>
          )}
        </aside>
        <div className="book-forms">
          <div id="editor-form" hidden={mini}>
            {library && billing ? (
              <EditorForm library={library} billingEnabled={billing.enabled} />
            ) : isLoading || isAuthenticated ? (
              <BriefLoading />
            ) : (
              <div className="card stack book-form-title">
                <h2>
                  {es ? "Guarda tu primer borrador" : "Save your first draft"}
                </h2>
                <p>
                  {es
                    ? "Inicia sesión para guardar tu historia y editarla en tu biblioteca."
                    : "Sign in to save your story and edit it in your library."}
                </p>
                <Link className="button primary" href="/books/new">
                  {es ? "Iniciar sesión para crear" : "Sign in to start"}{" "}
                  <ArrowRight size={18} />
                </Link>
              </div>
            )}
          </div>
          <div id="mini-form" hidden={!mini}>
            <MiniForm
              checkout={
                billing?.enabled === false ? "unavailable" : billing?.checkout
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export function BriefLoading() {
  const { t } = useLanguage();
  return <OpeningBook>{t("Opening the editor…")}</OpeningBook>;
}
