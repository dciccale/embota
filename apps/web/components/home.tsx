import { price } from "@embota/backend/catalog";
import { ArrowRight, BookOpen, Plus } from "lucide-react";
import Image from "next/image";
import { copy, type Locale } from "./copy";
import { Cast } from "./examples";
import { Account, ArrowLink, Brand, Language } from "./navigation";
import { Shelf } from "./shelf";

function Create({ lang }: { lang: Locale }) {
  return (
    <a className="button primary" href="/app">
      <span>{copy[lang].create}</span>
      <ArrowRight aria-hidden />
    </a>
  );
}

export function Home({ lang }: { lang: Locale }) {
  const t = copy[lang];
  const links = (
    <>
      <a href="#team">{t.team}</a>
      <a href="#characters">{t.cast}</a>
      <a href="#stories">{t.library}</a>
      <a href={t.pricing}>{t.pricingLabel}</a>
      <a href="#faq">{t.faq}</a>
    </>
  );
  return (
    <>
      <header className="masthead">
        <Brand lang={lang} />
        <nav className="desktop-nav">{links}</nav>
        <div className="actions">
          <Language lang={lang} />
          <Account lang={lang}>{links}</Account>
        </div>
      </header>
      <main className="home">
        <section className="hero wrap">
          <div className="intro">
            <h1>
              {t.heading}
              <br />
              {t.into}
              <span>{t.emphasis}</span>
            </h1>
            <p>{t.intro}</p>
            <div className="ctas">
              <Create lang={lang} />
              <a className="button secondary" href="#stories">
                <BookOpen size={19} />
                {t.browse}
              </a>
            </div>
            <a className="mini-link" href="/app/mini">
              {lang === "es" ? "Crear un Mini" : "Create a Mini"} ·{" "}
              {price("mini", lang)} <ArrowRight size={17} aria-hidden />
            </a>
          </div>
          <Image
            src="/studio/reading.webp"
            width={1536}
            height={1024}
            alt={t.heroAlt}
            className="hero-art"
            preload
            unoptimized
          />
        </section>
        <section id="team" className="chapter team">
          <div className="wrap">
            <h2 className="flourish">{t.teamTitle}</h2>
            <p className="lead">{t.teamIntro}</p>
            <div className="agents">
              {Object.entries(t.agents).map(([animal, [role, description]]) => (
                <article key={animal}>
                  <Image
                    src={`/studio/${animal}.webp`}
                    width={180}
                    height={180}
                    alt=""
                    unoptimized
                  />
                  <h3>{role}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section id="characters" className="chapter cast wrap">
          <h2>{t.castTitle}</h2>
          <p className="lead">{t.castIntro}</p>
          <p className="example">{t.castExample}</p>
          <Cast lang={lang} />
        </section>
        <section id="stories" className="chapter stories">
          <Shelf lang={lang} />
        </section>
        <section className="chapter faq wrap" id="faq">
          <h2>{t.questions}</h2>
          <div>
            {t.answers.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus size={21} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="closing wrap">
          <h2>{t.closing}</h2>
          <Create lang={lang} />
        </section>
      </main>
      <footer>
        <Brand lang={lang} />
        <nav>{links}</nav>
        <a href={t.privacy}>{t.privacyLabel}</a>
        <a href={t.terms}>{t.termsLabel}</a>
        <ArrowLink href="/app">{t.myBooks}</ArrowLink>
      </footer>
    </>
  );
}
