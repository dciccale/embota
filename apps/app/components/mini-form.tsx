"use client";
import { api } from "@embota/backend/api";
import { offers, price } from "@embota/backend/catalog";
import { useAction, useConvexAuth, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { BookActions, BookSteps, useStepHeading } from "./book-steps";
import { useLanguage } from "./language";
import {
  miniAnswers,
  miniBrief,
  miniIdeaLimit,
  miniStorageKey,
} from "./mini-brief";
import { type DraftFields, StoryFields } from "./story-fields";
import { useTask } from "./studio";

const mini = offers.mini;
type Step = "story" | "character";
export function MiniForm({
  draft,
  step,
  onStep,
  checkout,
}: {
  draft: DraftFields;
  step: Step;
  onStep: (step: Step) => void;
  checkout?: FunctionReturnType<typeof api.billing.options>["checkout"];
}) {
  const { lang, t } = useLanguage();
  const es = lang === "es";
  const { isLoading, isAuthenticated } = useConvexAuth();
  const create = useMutation(api.books.create);
  const open = useAction(api.checkout.open);
  const { run, busy, notice } = useTask();
  const { answers, update } = draft;
  const story = step === "story";
  const { heading, focusHeading } = useStepHeading();
  const [warning, setWarning] = useState("");
  function changeStep(next: Step) {
    setWarning("");
    onStep(next);
    focusHeading();
  }
  function field(name: "name" | "looks" | "friend") {
    return {
      name,
      value: answers[name],
      required: name === "name",
      onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
        update({ [name]: event.target.value }),
    };
  }
  const unavailable = checkout === "unavailable";
  return (
    <form
      method="post"
      autoComplete="off"
      className="card stack mini-page"
      onSubmit={(event) => {
        event.preventDefault();
        if (story) {
          if (!miniAnswers.shape.idea.safeParse(answers.idea).success) {
            setWarning(
              es ? "Escribe una idea para el cuento." : "Enter a story idea.",
            );
            return;
          }
          changeStep("character");
          return;
        }
        setWarning("");
        const result = miniAnswers.safeParse(answers);
        if (!result.success) {
          setWarning(
            es
              ? "Indica quién protagoniza el cuento."
              : "Enter the main character.",
          );
          return;
        }
        if (!isAuthenticated) {
          try {
            sessionStorage.setItem(miniStorageKey, JSON.stringify(result.data));
          } catch {
            setWarning(
              es
                ? "Permite que el navegador guarde tus respuestas para iniciar sesión."
                : "Allow browser storage to keep your answers during sign-in.",
            );
            return;
          }
          window.location.assign("/app/sign-in?redirect_url=%2Fapp%2Fmini");
          return;
        }
        run(async () => {
          const bookId = await create({
            mini: true,
            ...miniBrief(result.data, lang),
            composition: "full-page",
            aspectRatio: "square",
            keepNarration: false,
            targetPageCount: mini.pages,
            reviewStoryboard: false,
          });
          try {
            sessionStorage.removeItem(miniStorageKey);
          } catch {
            // No saved answers if the browser blocks storage.
          }
          const book = `/app/books/${bookId}`;
          try {
            const url = await open({ bookId, plan: "mini", locale: lang });
            window.location.replace(url ?? book);
          } catch {
            window.location.replace(book);
          }
        });
      }}
    >
      <BookSteps story={story} second="character" />
      {story ? (
        <StoryFields draft={draft} mini heading={heading} />
      ) : (
        <>
          <div className="book-form-title">
            <h2 ref={heading} tabIndex={-1}>
              <label htmlFor="mini-character">
                {es
                  ? "¿Quién protagoniza el cuento?"
                  : "Who’s the main character?"}
              </label>
            </h2>
            <input
              id="mini-character"
              {...field("name")}
              maxLength={54}
              placeholder={
                es ? "Nilo, un zorro curioso" : "Nilo, a curious fox"
              }
            />
          </div>
          <label>
            {es
              ? "¿Qué aspecto tiene? (opcional)"
              : "What do they look like? (optional)"}
            <input
              {...field("looks")}
              maxLength={300}
              placeholder={
                es
                  ? "Pelo rojizo y un pañuelo azul"
                  : "Red fur and a blue scarf"
              }
            />
          </label>
          <label>
            {es
              ? "¿Quién o qué le acompaña? (opcional)"
              : "Who or what comes along? (optional)"}
            <input
              {...field("friend")}
              maxLength={200}
              placeholder={
                es ? "Una luciérnaga llamada Luz" : "A firefly called Glow"
              }
            />
          </label>
          <div className="mini-checkout">
            <p>
              {es
                ? "Empezamos a crear tu Mini después del pago. No hay vista previa antes de pagar."
                : "We start creating your Mini after payment. There’s no preview before you pay."}
            </p>
            <small>
              {es
                ? "Te avisaremos por correo cuando el PDF esté en tu biblioteca personal. Podrás editar el texto y pedir un redibujo."
                : "We’ll email you when the PDF is in your personal library. You can edit the text and request one redraw."}{" "}
              {t("One payment per book. No subscription.")}{" "}
              {es ? "Impuestos incluidos." : "Tax included."}
            </small>
          </div>
          {checkout === "sandbox" && (
            <small>{t("Stripe sandbox · Test payments only.")}</small>
          )}
          {unavailable && (
            <p role="status">{t("Checkout is temporarily unavailable.")}</p>
          )}
          {notice}
        </>
      )}
      {warning && <p role="alert">{warning}</p>}
      <BookActions
        back={story ? undefined : () => changeStep("story")}
        busy={busy}
        disabled={
          story
            ? answers.idea.length > miniIdeaLimit
            : isLoading || (isAuthenticated && !checkout) || unavailable
        }
        label={
          story
            ? es
              ? "Describir al protagonista"
              : "Describe the character"
            : `${es ? "Ir al pago" : "Go to checkout"} · ${price("mini", lang)}`
        }
      />
    </form>
  );
}
