import { price } from "@embota/backend/catalog";
import { ArrowRight, BookOpen, Plus } from "lucide-react";
import Image from "next/image";
import { copy, type Locale } from "./copy";
import { Cast, ScienceShowcase } from "./examples";
import { Account, ArrowLink, Brand, Language } from "./navigation";
import { scienceCopy } from "./science-copy";
import { Shelf } from "./shelf";

function Create({ label, href = "/app" }: { label: string; href?: string }) {
  return (
    <a className="button primary" href={href}>
      <span>{label}</span>
      <ArrowRight aria-hidden />
    </a>
  );
}

export function Home({ lang }: { lang: Locale }) {
  const t = copy[lang];
  const s = scienceCopy[lang];
  const links = (
    <>
      <a href="#team">{t.team}</a>
      <a href="#characters">
        <span data-only="stories">{t.cast}</span>
        <span data-only="science">{s.inside}</span>
      </a>
      <a href="#stories">
        <span data-only="stories">{t.library}</span>
        <span data-only="science">{s.library}</span>
      </a>
      <a href={t.pricing}>{t.pricingLabel}</a>
      <a href="#faq">{t.faq}</a>
    </>
  );
  return (
    <>
      <header className="masthead">
        <Brand lang={lang} showSwitch />
        <nav className="desktop-nav">{links}</nav>
        <div className="actions">
          <Language lang={lang} />
          <Account lang={lang}>{links}</Account>
        </div>
      </header>
      <main className="home">
        <section className="hero wrap" data-only="stories">
          <div className="intro">
            <h1>
              {t.heading}
              <br />
              {t.into}
              <span>{t.emphasis}</span>
            </h1>
            <p>{t.intro}</p>
            <div className="ctas">
              <Create label={t.create} />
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
        <section className="hero wrap" data-only="science">
          <div className="intro">
            <h1>
              {s.heading}
              <br />
              {s.into}
              <span>{s.emphasis}</span>
            </h1>
            <p>{s.intro}</p>
            <div className="ctas">
              <Create label={s.create} href="/app/books/new" />
              <a className="button secondary" href="#stories">
                <BookOpen size={19} />
                {s.browse}
              </a>
            </div>
            <a className="mini-link" href={t.pricing}>
              {s.priceNote} <ArrowRight size={17} aria-hidden />
            </a>
          </div>
          <Image
            src="/studio/discover.webp"
            width={1400}
            height={1050}
            alt={s.heroAlt}
            className="hero-art"
            unoptimized
          />
        </section>
        <section id="team" className="chapter team">
          <div className="wrap" data-only="stories">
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
          <div className="wrap" data-only="science">
            <h2 className="flourish">{s.teamTitle}</h2>
            <p className="lead">{s.teamIntro}</p>
            <div className="agents">
              {Object.entries(s.agents).map(([animal, [role, description]]) => (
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
          <div data-only="stories">
            <h2>{t.castTitle}</h2>
            <p className="lead">{t.castIntro}</p>
            <p className="example">{t.castExample}</p>
            <Cast lang={lang} />
          </div>
          <div data-only="science">
            <h2>{s.showcaseTitle}</h2>
            <p className="lead">{s.showcaseIntro}</p>
            <p className="example">{s.showcaseExample}</p>
            <ScienceShowcase lang={lang} />
          </div>
        </section>
        <section id="stories" className="chapter stories">
          <Shelf lang={lang} />
        </section>
        <div id="faq">
          <section className="chapter faq wrap" data-only="stories">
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
          <section className="chapter faq wrap" data-only="science">
            <h2>{s.questions}</h2>
            <div>
              {s.answers.map(([question, answer]) => (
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
        </div>
        <section className="closing wrap">
          <div data-only="stories">
            <h2>{t.closing}</h2>
            <Create label={t.create} />
          </div>
          <div data-only="science">
            <h2>{s.closing}</h2>
            <Create label={s.create} href="/app/books/new" />
          </div>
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
