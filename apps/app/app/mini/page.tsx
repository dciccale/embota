"use client";
import { api } from "@embota/backend/api";
import { offers, price } from "@embota/backend/catalog";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { ArrowRight, BookOpen } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { websiteHome } from "@/auth-navigation";
import { LanguageSwitcher, useLanguage } from "@/components/language";
import { useTask } from "@/components/studio";
import "./mini.css";

const storageKey = "embota.mini";
const mini = offers.mini;
export default function Mini() {
  const { lang, label, t } = useLanguage();
  const es = lang === "es";
  const { isLoading, isAuthenticated } = useConvexAuth();
  const options = useQuery(api.billing.options, isAuthenticated ? {} : "skip");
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
  const [restored, setRestored] = useState(false);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        const values = JSON.parse(saved);
        setAnswers((current) =>
          Object.keys(current).every((k) => typeof values?.[k] === "string")
            ? values
            : current,
        );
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
  const unavailable = options?.checkout === "unavailable";
  return (
    <main className="narrow mini-page stack">
      <div className="row">
        <a className="brand" href={websiteHome(lang)}>
          <BookOpen />
          embota
        </a>
        <LanguageSwitcher />
      </div>
      <div className="mini-intro">
        <div>
          <span className="kicker">Mini · {price("mini", lang)}</span>
          <h1>
            {es
              ? "Tú pones la idea. Nosotros hacemos el resto."
              : "You bring the idea. We do the rest."}
          </h1>
          <p>
            {es
              ? `Creamos la portada y las ${mini.pages} páginas de tu cuento después del pago. Mini no tiene vista previa antes de pagar.`
              : `We create the cover and all ${mini.pages} pages after payment. Mini has no preview before payment.`}
          </p>
        </div>
        <Image
          src="/app/studio/fox.webp"
          width={142}
          height={142}
          alt=""
          unoptimized
        />
      </div>
      <form
        method="post"
        autoComplete="off"
        className="card stack"
        onSubmit={(event) => {
          event.preventDefault();
          setWarning("");
          const { name, looks, friend, idea, age, language, style } = answers;
          if ([name, looks, friend, idea].some((s) => !s.trim())) {
            setWarning(
              es
                ? "Completa todas las respuestas."
                : "Please complete all answers.",
            );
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
        <div>
          <h2>
            {es ? "1. ¿Quién protagoniza el cuento?" : "1. Who is the hero?"}
          </h2>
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
        </div>
        <label>
          {es ? "2. ¿Cómo es?" : "2. What do they look like?"}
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
            ? "3. ¿Cuál es su juguete favorito o quién es su mejor amigo?"
            : "3. What’s their favourite toy or who’s their best friend?"}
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
        <label>
          {es ? "4. ¿De qué va el cuento?" : "4. What is the story about?"}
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
        <div>
          <h2>
            {es
              ? "5. ¿En qué idioma y con qué estilo?"
              : "5. Which language and art style?"}
          </h2>
          <div className="fields">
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
            <label>
              {t("Illustration style")}
              <select {...field("style")}>
                {[
                  "Gouache",
                  "Watercolor",
                  "Paper cutout",
                  "Colored pencil",
                  "Vintage comic",
                ].map((v) => (
                  <option key={v} value={v}>
                    {label(v)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <p>
          {es
            ? `Te avisaremos por correo cuando esté listo. Podrás corregir el texto, usar ${mini.redraws} redibujo y descargar el PDF para imprimir en casa.`
            : `We’ll email you when it’s ready. You can edit the text, use ${mini.redraws} redraw and download the PDF to print at home.`}
        </p>
        <small>
          {t("One payment per book. No subscription.")}{" "}
          {es
            ? "Impuestos incluidos. Se guardará en tu biblioteca personal."
            : "Tax included. Saved in your personal library."}
        </small>
        {options?.checkout === "sandbox" && (
          <small>{t("Stripe sandbox · Test payments only.")}</small>
        )}
        {unavailable && (
          <p role="status">{t("Checkout is temporarily unavailable.")}</p>
        )}
        {warning && <p role="alert">{warning}</p>}
        {notice}
        <button
          type="submit"
          className="primary"
          disabled={
            !restored ||
            busy ||
            isLoading ||
            (isAuthenticated && !options) ||
            unavailable
          }
        >
          {es ? "Ir al pago" : "Continue to checkout"} · {price("mini", lang)}{" "}
          <ArrowRight size={18} />
        </button>
      </form>
    </main>
  );
}
