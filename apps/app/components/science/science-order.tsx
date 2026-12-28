import { api } from "@embota/backend/api";
import { offers, price, sciencePlan } from "@embota/backend/catalog";
import { ages, bookPages } from "@embota/world-science";
import { ideas, team } from "@embota/world-science/look";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowRight, Check } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { useLanguage } from "../language";
import type { Library } from "../library";
import { useTask } from "../studio";
import { StylePicker } from "../style-picker";
import "../new-book.css";

const years = Array.from(
  { length: ages.max - ages.min + 1 },
  (_, i) => ages.min + i,
);

function Ideas({ choose }: { choose: (question: string) => void }) {
  const { t, lang } = useLanguage();
  const [at, open] = useState(0);
  return (
    <div className="ideas">
      <small>{t("Or start from one of these:")}</small>
      <div className="cast-tabs">
        {ideas.map(({ field }, i) => (
          <button
            key={field.en}
            type="button"
            aria-pressed={i === at}
            onClick={() => open(i)}
          >
            {field[lang]}
          </button>
        ))}
      </div>
      <ul>
        {ideas[at]?.questions.map((question) => (
          <li key={question.en}>
            <button type="button" onClick={() => choose(question[lang])}>
              {question[lang]}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Guide() {
  const { t, lang } = useLanguage();
  const es = lang === "es";
  const { redraws } = offers[sciencePlan];
  const parts = [
    es
      ? `Portada y ${bookPages} páginas con ilustraciones grandes`
      : `A cover and ${bookPages} pages with large pictures`,
    t("Diagrams with names where they help"),
    t("Facts that come from sources you can open"),
    t("Something to try at home and a list of new words"),
    es
      ? `Textos que puedes cambiar y ${redraws} dibujos nuevos`
      : `Words that you can change and ${redraws} new pictures`,
    t("A PDF to read on screen or print at home"),
  ];
  return (
    <aside className="book-guide">
      <Image
        src="/app/studio/discover.webp"
        alt=""
        width={1400}
        height={1050}
        unoptimized
      />
      <h2>{t("Your book includes")}</h2>
      <ul>
        {parts.map((part) => (
          <li key={part}>
            <Check aria-hidden="true" />
            {part}
          </li>
        ))}
      </ul>
    </aside>
  );
}

export function ScienceOrder({ library }: { library: Library }) {
  const { t, lang } = useLanguage();
  const es = lang === "es";
  const create = useMutation(api.science.books.create);
  const open = useAction(api.checkout.open);
  const billing = useQuery(api.billing.options, {});
  const router = useRouter();
  const [request, ask] = useState("");
  const [age, setAge] = useState(7);
  const [language, setLanguage] = useState<string>(lang);
  const [style, setStyle] = useState("Gouache");
  const { run, busy, notice } = useTask();
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const billed = billing?.enabled !== false;
  const unavailable = billed && billing?.checkout === "unavailable";
  return (
    <section className="new-book">
      <div className="book-start-title">
        <span className="kicker">{t("New science book")}</span>
        <h1 id={id}>{t("What does your child want to know?")}</h1>
      </div>
      <div className="book-start-body">
        <Guide />
        <form
          className="book-forms card stack"
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              const { workspaceId } = library;
              const order = { request, age, language, style, workspaceId };
              const bookId = await create(order);
              if (!billed) {
                router.push(`/books/${bookId}`);
                return;
              }
              const book = `/app/books/${bookId}`;
              try {
                const url = await open({
                  bookId,
                  plan: sciencePlan,
                  locale: lang,
                });
                window.location.replace(url ?? book);
              } catch {
                window.location.replace(book);
              }
            });
          }}
        >
          <textarea
            ref={field}
            aria-labelledby={id}
            className="question"
            rows={3}
            minLength={3}
            maxLength={4000}
            required
            value={request}
            onChange={(event) => ask(event.target.value)}
            placeholder={t(
              "Write the question as your child asks it. You can add what they already know.",
            )}
          />
          <Ideas
            choose={(question) => {
              ask(question);
              field.current?.focus();
            }}
          />
          <div className="fields">
            <label>
              {t("Age")}
              <select
                value={age}
                onChange={(event) => setAge(Number(event.target.value))}
              >
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year} {t("years")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Language")}
              <select
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
              >
                <option value="es">Español</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
          <p className="level" aria-live="polite">
            {age <= 5
              ? t(
                  "One idea, short sentences and things that a child can touch or see. To read together.",
                )
              : age <= 8
                ? t(
                    "One cause leads to the next, with everyday comparisons. To read together or alone.",
                  )
                : t(
                    "Longer pages with evidence, numbers and how scientists found it out. To read alone.",
                  )}
          </p>
          <StylePicker value={style} onChange={setStyle} />
          {billing?.checkout === "sandbox" && (
            <small>{t("Stripe sandbox · Test payments only.")}</small>
          )}
          {unavailable && (
            <p role="status">{t("Checkout is temporarily unavailable.")}</p>
          )}
          {notice}
          <div>
            <div className="book-step-actions">
              <button
                type="submit"
                className="primary"
                disabled={busy || !billing || unavailable}
              >
                {billed
                  ? `${es ? "Ir al pago" : "Go to checkout"} · ${price(sciencePlan, lang)}`
                  : t("Make the book")}{" "}
                <ArrowRight size={18} />
              </button>
            </div>
            <small>
              {billed
                ? es
                  ? "Empezamos a crear el libro después del pago. Tarda entre 30 y 50 minutos y te avisaremos por correo cuando esté listo. Pago único por libro, sin suscripción. Impuestos incluidos."
                  : "We start making the book after payment. It takes between 30 and 50 minutes, and we’ll email you when it’s ready. One payment per book. No subscription. Tax included."
                : t("A science book takes between 30 and 50 minutes.")}
            </small>
          </div>
        </form>
      </div>
      <section className="creative-team" aria-label={t("Who makes your book")}>
        {team.map(([animal, name, work]) => (
          <div key={animal} className="team-member">
            <Image
              src={`/app/studio/${animal}.webp`}
              alt=""
              width={80}
              height={80}
              unoptimized
            />
            <span>
              <strong>{t(name)}</strong>
              <small>{t(work)}</small>
            </span>
          </div>
        ))}
      </section>
    </section>
  );
}
