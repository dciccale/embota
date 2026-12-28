import type { ReactNode } from "react";
import { copy, type Locale } from "./copy";
import { ArrowLink, Brand, Language } from "./navigation";
import "./privacy.css";

export function Privacy({
  lang,
  page = "privacy",
  date = "2026-12-22",
  children,
}: {
  lang: Locale;
  page?: "privacy" | "terms";
  date?: string;
  children: ReactNode;
}) {
  const formatted = new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
  const t = copy[lang];
  return (
    <>
      <header>
        <Brand lang={lang} showSwitch />
        <Language lang={lang} page={page} />
      </header>
      <main className="privacy">
        <time dateTime={date}>{formatted}</time>
        {children}
      </main>
      <footer>
        <Brand lang={lang} />
        {page === "privacy" ? (
          <a href={t.terms}>{t.termsLabel}</a>
        ) : (
          <a href={t.privacy}>{t.privacyLabel}</a>
        )}
        <ArrowLink href={t.home}>
          {lang === "es" ? "Volver al inicio" : "Back home"}
        </ArrowLink>
      </footer>
    </>
  );
}
