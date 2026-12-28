import { api } from "@embota/backend/api";
import { offers, price, sciencePlan } from "@embota/backend/catalog";
import type { Id } from "@embota/backend/dataModel";
import { writingSteps } from "@embota/world-science";
import { type Member, team } from "@embota/world-science/look";
import { useAction, useMutation, useQuery } from "convex/react";
import { Download } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "../language";
import { OpeningBook } from "../opening-book";
import { Art, useAssets, useTask } from "../studio";
import { TeamProgress } from "../team-progress";
import { painting, placing, printing, repainting, workOf } from "./activity";
import { ScienceEditor } from "./science-editor";
import { type Edition, type Science, ScienceReader } from "./science-reader";

function Progress({ story }: { story: Science }) {
  const { t, lang } = useLanguage();
  const { book, written, pictures } = story;
  // A finished book comes back here when a parent changes it.
  const finished = !!story.pdfKey;
  const step =
    book.status === "writing"
      ? writingSteps.find((name) => !written.includes(name))
      : undefined;
  const [lead, title, text] = step
    ? workOf(step)
    : book.status === "exporting_pdf"
      ? printing
      : book.changing
        ? repainting
        : finished
          ? placing
          : painting;
  const done = step ? written.length : pictures.painted;
  const all = step ? writingSteps.length : pictures.planned;
  const results: Record<Member, string | null> = {
    otter: written.includes("dossier") ? t("Facts collected") : null,
    elephant: written.includes("edit") ? t("Book written") : null,
    tortoise: written.includes("check") ? t("Sentences checked") : null,
    chameleon: null,
  };
  return (
    <TeamProgress
      lead={lead}
      name={t(team.find(([id]) => id === lead)?.[1] ?? "Illustrator")}
      title={t(title)}
      team={team.map(([id, name]) => ({
        id,
        name: t(name),
        done: results[id],
      }))}
      inLine={story.inLine}
      hint={
        finished
          ? undefined
          : t("A science book takes between 30 and 50 minutes.")
      }
    >
      <p>{t(text)}</p>
      {!finished && all > 0 && (
        <div className="page-progress">
          <strong>
            {step
              ? `${t("Step")} ${done + 1} ${t("of")} ${all}`
              : lang === "es"
                ? `${done} de ${all} imágenes`
                : `${done} of ${all} pictures`}
          </strong>
          <div aria-hidden="true">
            {Array.from({ length: all }, (_, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: The marks have no other identity.
                key={i}
                data-progress={
                  i < done ? "done" : i === done ? "checking" : "waiting"
                }
              />
            ))}
          </div>
        </div>
      )}
    </TeamProgress>
  );
}

function Unpaid({ story }: { story: Science }) {
  const { book, pendingPlan, buyer, canCancelCheckout, canEdit } = story;
  const { lang, t } = useLanguage();
  const es = lang === "es";
  const { run, busy, notice } = useTask();
  const open = useAction(api.checkout.open);
  const options = useQuery(api.billing.options, {});
  const plan = pendingPlan ?? sciencePlan;
  const { redraws } = offers[sciencePlan];
  function checkout(cancel: boolean) {
    run(async () => {
      const url = await open({
        bookId: book._id,
        plan,
        locale: lang,
        cancel,
      });
      if (url) window.location.assign(url);
    });
  }
  return (
    <section className="card stack narrow">
      <p style={{ whiteSpace: "pre-line" }}>{book.request}</p>
      <p>
        {es
          ? `Empezamos a crear tu libro de ciencia después del pago. Incluye texto editable, ${redraws} dibujos nuevos y PDF listo para leer o imprimir en casa.`
          : `We start making your science book after payment. It includes text edits, ${redraws} new pictures and a PDF to read or print at home.`}
      </p>
      {options?.checkout === "sandbox" && (
        <small>{t("Stripe sandbox · Test payments only.")}</small>
      )}
      {options?.checkout === "unavailable" && !pendingPlan ? (
        <p>{t("Checkout is temporarily unavailable.")}</p>
      ) : pendingPlan && !buyer ? (
        <p>{t("Another member started the checkout for this book.")}</p>
      ) : canEdit ? (
        <button
          className="primary"
          type="button"
          disabled={busy || !options}
          onClick={() => checkout(false)}
        >
          {t("Finish checkout")} · {price(sciencePlan, lang)}
        </button>
      ) : null}
      {pendingPlan && canCancelCheckout && (
        <button type="button" disabled={busy} onClick={() => checkout(true)}>
          {es ? "Cancelar el pago" : "Cancel checkout"}
        </button>
      )}
      <small>
        {t("One payment per book. No subscription.")}{" "}
        {es ? "Impuestos incluidos." : "Tax included."}
      </small>
      {notice}
    </section>
  );
}

function Failure({ story }: { story: Science }) {
  const { t, lang, label } = useLanguage();
  const es = lang === "es";
  const retry = useMutation(api.science.books.retry);
  const { run, busy, notice } = useTask();
  const { book } = story;
  const [request, ask] = useState("");
  return (
    <section className="card stack narrow">
      <p className="error">{label(book.errorMessage ?? "")}</p>
      {notice}
      {story.canEdit &&
        (book.refused ? (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => retry({ bookId: book._id, request }));
            }}
          >
            <p>
              {es
                ? "No tienes que volver a pagar. Escribe otra pregunta y empezaremos de nuevo."
                : "You don’t need to pay again. Write another question and we’ll start again."}
            </p>
            <textarea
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
            <button type="submit" className="primary" disabled={busy}>
              {t("Try again")}
            </button>
          </form>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => run(() => retry({ bookId: book._id }))}
          >
            {t("Try again")}
          </button>
        ))}
    </section>
  );
}

// The finished pictures, while the team works on the rest.
function Pictures({ story }: { story: Science }) {
  const { t } = useLanguage();
  const { book, pages } = story;
  const asset = useAssets(book._id, [
    book.coverKey,
    ...pages.map((p) => p.key),
  ]);
  return (
    <div className="science-pictures">
      {book.coverKey && (
        <Art image={asset(book.coverKey, "small")} alt={t("Cover")} />
      )}
      {pages.map(({ page, key }) => (
        <Art
          key={page}
          image={asset(key, "small")}
          alt={`${t("Page")} ${page}`}
        />
      ))}
    </div>
  );
}

// Members who cannot edit this book read it here.
function Shared({ story, edition }: { story: Science; edition: Edition }) {
  const { t } = useLanguage();
  const { text, cover, spreads } = edition;
  const asset = useAssets(story.book._id, [
    cover.key,
    ...spreads.map((s) => s.key),
    story.pdfKey,
  ]);
  const link = asset(story.pdfKey)?.url;
  return (
    <>
      <div className="row">
        <p>
          {t("You can read this book. Its author chooses who can edit it.")}
        </p>
        {link && (
          <a className="button primary" href={link} download>
            <Download size={17} /> {t("Download digital PDF")}
          </a>
        )}
      </div>
      <ScienceReader
        story={story}
        edition={edition}
        draft={{ text, labels: spreads.map((s) => s.labels) }}
        asset={asset}
      />
    </>
  );
}

function Finished({
  story,
  at,
  go,
}: {
  story: Science;
  at: number;
  go: (page: number) => void;
}) {
  const { t } = useLanguage();
  const edition = useQuery(api.science.edits.get, { bookId: story.book._id });
  if (edition === undefined)
    return <OpeningBook>{t("Opening your book…")}</OpeningBook>;
  if (!edition) return <p className="heading">{t("Book unavailable.")}</p>;
  return story.canEdit ? (
    <ScienceEditor story={story} edition={edition} at={at} go={go} />
  ) : (
    <Shared story={story} edition={edition} />
  );
}

function View({ story }: { story: Science }) {
  const { t, label } = useLanguage();
  // The page stays open while a new picture replaces the editor for a moment.
  const [at, go] = useState(0);
  const { book } = story;
  return (
    <section className="workshop">
      <div className="work-title">
        <div>
          <span className="kicker">{t("Science book")}</span>
          <h1>{book.title}</h1>
          <p>
            {book.title !== book.request && `${book.request} · `}
            {book.age} {t("years")} · {label(book.style)} ·{" "}
            {book.language.toUpperCase()}
          </p>
        </div>
      </div>
      {book.status === "draft" ? (
        <Unpaid story={story} />
      ) : book.status === "failed" ? (
        <Failure story={story} />
      ) : book.status === "ready" ? (
        <Finished story={story} at={at} go={go} />
      ) : book.status === "deleting" ? (
        <p role="status">{t("Removing this book…")}</p>
      ) : (
        <Progress story={story} />
      )}
      {book.status !== "draft" &&
        book.status !== "ready" &&
        book.status !== "deleting" && <Pictures story={story} />}
    </section>
  );
}
export function ScienceBook({ bookId }: { bookId: Id<"books"> }) {
  const { t } = useLanguage();
  const story = useQuery(api.science.books.get, { bookId });
  if (story === undefined)
    return <OpeningBook>{t("Opening your book…")}</OpeningBook>;
  return story ? (
    <View story={story} />
  ) : (
    <p className="heading">{t("Book unavailable.")}</p>
  );
}
