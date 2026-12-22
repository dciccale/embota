import type { ReactNode } from "react";
import { copy, type Locale } from "./copy";
import { ArrowLink, Brand, Language } from "./navigation";
import "./privacy.css";

export function Privacy({
  lang,
  children,
}: {
  lang: Locale;
  children: ReactNode;
}) {
  return (
    <>
      <header>
        <Brand lang={lang} />
        <Language lang={lang} page="privacy" />
      </header>
      <main className="privacy">
        <time dateTime="2026-12-22">
          {lang === "es" ? "22 de diciembre de 2026" : "22 December 2026"}
        </time>
        {children}
      </main>
      <footer>
        <Brand lang={lang} />
        <ArrowLink href={copy[lang].home}>
          {lang === "es" ? "Volver al inicio" : "Back home"}
        </ArrowLink>
      </footer>
    </>
  );
}
