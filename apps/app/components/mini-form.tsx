"use client";
import { api } from "@embota/backend/api";
import { offers, price } from "@embota/backend/catalog";
import { useAction, useConvexAuth, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "./language";
import { useTask } from "./studio";
import { StylePicker } from "./style-picker";

const storageKey = "embota.mini";
const mini = offers.mini;
export function MiniForm({
  checkout,
}: {
  checkout?: FunctionReturnType<typeof api.billing.options>["checkout"];
}) {
  const { lang, t } = useLanguage();
  const es = lang === "es";
  const { isLoading, isAuthenticated } = useConvexAuth();
  const create = useMutation(api.books.create);
  const open = useAction(api.checkout.open);
  const { run, busy, notice } = useTask();
  const [answers, setAnswers] = useState({
    name: "",
    age: "5",
    looks: "",
    friend: "",
    idea: "",
    language: String(lang),
    style: "Watercolor",
  });
  const [story, setStory] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  function showStory(next: boolean) {
    setWarning("");
    setStory(next);
    requestAnimationFrame(() => {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: "nearest" });
    });
  }
  const [restored, setRestored] = useState(false);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        const values = JSON.parse(saved);
        if (
          ["name", "age", "looks", "friend", "idea", "language", "style"].every(
            (key) => typeof values?.[key] === "string" && values[key].trim(),
          )
        ) {
          setAnswers(values);
          setStory(true);
        }
      }
    } catch {
      // If storage is blocked, do not redirect away from an unsaved form.
    } finally {
      setRestored(true);
    }
  }, []);
  function field(name: keyof typeof answers) {
    return {
      name,
      value: answers[name],
      required: true,
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => setAnswers({ ...answers, [name]: e.target.value }),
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
        setWarning("");
        const { name, looks, friend, idea, age, language, style } = answers;
        if (
          [name, looks, friend, ...(story ? [idea] : [])].some((s) => !s.trim())
        ) {
          setWarning(
            es
              ? "Completa todas las respuestas."
              : "Please complete all answers.",
          );
          return;
        }
        if (!story) {
          showStory(true);
          return;
        }
        if (!isAuthenticated) {
          try {
            sessionStorage.setItem(storageKey, JSON.stringify(answers));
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
            ageGroup: Number(age),
            language,
            artStylePreset: style,
            composition: "full-page",
            aspectRatio: "square",
            keepNarration: false,
            targetPageCount: mini.pages,
            reviewStoryboard: false,
            userPrompt: es
              ? `Protagonista: ${name}, ${age} años.\nAspecto: ${looks}\nJuguete o amigo favorito: ${friend}\nHistoria: ${idea}`
              : `Hero: ${name}, age ${age}.\nAppearance: ${looks}\nFavourite toy or friend: ${friend}\nStory: ${idea}`,
          });
          try {
            sessionStorage.removeItem(storageKey);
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
      <div className="book-form-title">
        <div className="mini-steps">
          <span className="kicker">
            {es ? "Paso" : "Step"} {story ? 2 : 1} {es ? "de" : "of"} 2
          </span>
          <span aria-hidden="true" data-last={story} />
        </div>
        <h2 ref={title} tabIndex={-1}>
          {story
            ? es
              ? "La historia y el estilo"
              : "The story and style"
            : es
              ? "¿Quién protagoniza el cuento?"
              : "Who’s the hero?"}
        </h2>
        <p>
          {es
            ? "Empezamos a crear tu Mini después del pago. No hay vista previa antes de pagar."
            : "We start creating your Mini after payment. There’s no preview before you pay."}
        </p>
      </div>
      {!story ? (
        <>
          <div className="fields">
            <label>
              {es ? "Nombre o apodo" : "First name or nickname"}
              <input {...field("name")} maxLength={54} />
            </label>
            <label>
              {es ? "Edad (de 1 a 8 años)" : "Age (1–8 years)"}
              <input {...field("age")} type="number" min={1} max={8} />
            </label>
          </div>
          <label>
            {es ? "¿Cómo es?" : "What do they look like?"}
            <input
              {...field("looks")}
              maxLength={300}
              placeholder={
                es
                  ? "Pelo rizado, gafas y botas rojas"
                  : "Curly hair, glasses and red boots"
              }
            />
          </label>
          <label>
            {es
              ? "¿Cuál es su juguete favorito o quién es su mejor amigo?"
              : "What’s their favourite toy or who’s their best friend?"}
            <input
              {...field("friend")}
              maxLength={200}
              placeholder={
                es
                  ? "Un conejo de peluche llamado Nube"
                  : "A toy rabbit called Cloud"
              }
            />
          </label>
        </>
      ) : (
        <>
          <label>
            {es ? "¿De qué va el cuento?" : "What is the story about?"}
            <textarea
              {...field("idea")}
              rows={3}
              maxLength={1200}
              placeholder={
                es
                  ? "Una aventura en un jardín de estrellas…"
                  : "An adventure in a garden of stars…"
              }
            />
          </label>
          <label>
            {t("Book language")}
            <select {...field("language")}>
              {Object.entries({
                en: "English",
                es: "Español",
                fr: "Français",
                de: "Deutsch",
                it: "Italiano",
                pt: "Português",
                ca: "Català",
              }).map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <StylePicker
            value={answers.style}
            onChange={(style) => setAnswers({ ...answers, style })}
          />
          <small>
            {es
              ? "Te avisaremos por correo cuando el PDF esté en tu biblioteca personal. Podrás editar el texto y pedir un redibujo."
              : "We’ll email you when the PDF is in your personal library. You can edit the text and request one redraw."}{" "}
            {t("One payment per book. No subscription.")}{" "}
            {es ? "Impuestos incluidos." : "Tax included."}
          </small>
        </>
      )}
      {checkout === "sandbox" && (
        <small>{t("Stripe sandbox · Test payments only.")}</small>
      )}
      {unavailable && (
        <p role="status">{t("Checkout is temporarily unavailable.")}</p>
      )}
      {warning && <p role="alert">{warning}</p>}
      {notice}
      <div className="mini-actions">
        {story && (
          <button
            type="button"
            disabled={busy}
            onClick={() => showStory(false)}
          >
            <ArrowLeft size={17} /> {es ? "Atrás" : "Back"}
          </button>
        )}
        <button
          key={story ? "checkout" : "continue"}
          type="submit"
          className="primary"
          disabled={
            !restored ||
            busy ||
            (story &&
              (isLoading || (isAuthenticated && !checkout) || unavailable))
          }
        >
          {story
            ? `${es ? "Ir al pago" : "Continue to checkout"} · ${price("mini", lang)}`
            : es
              ? "Continuar"
              : "Continue"}
          <ArrowRight size={18} />
        </button>
      </div>
    </form>
  );
}
