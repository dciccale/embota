"use client";
import { api } from "@embota/backend/api";
import { isPaid, price } from "@embota/backend/catalog";
import {
  type BookLanguage,
  bookLanguages,
  isBookLanguage,
  sameLanguage,
} from "@embota/world-stories";
import { useAction, useQuery } from "convex/react";
import { ArrowRight, Languages, LoaderCircle, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useLanguage } from "@/components/language";
import { type Story, useTask } from "./studio";

const languageEntries = Object.entries(bookLanguages) as [
  BookLanguage,
  string,
][];

function languageName(code: string) {
  return isBookLanguage(code) ? bookLanguages[code] : code.toUpperCase();
}

function defaultTarget(
  sourceLanguage: string,
  existing: readonly { language: string }[],
): BookLanguage {
  const choices = languageEntries
    .map(([code]) => code)
    .filter((code) => !sameLanguage(code, sourceLanguage));
  const preferred: BookLanguage[] = sameLanguage(sourceLanguage, "es")
    ? ["en", "ca", "fr", "pt", "it", "de"]
    : ["es", "en", "fr", "de", "it", "pt", "ca"];
  const created = new Set(
    existing.map((item) => item.language.split("-")[0]?.toLowerCase()),
  );
  return (
    preferred.find((code) => choices.includes(code) && !created.has(code)) ??
    preferred.find((code) => choices.includes(code)) ??
    choices[0] ??
    "en"
  );
}

function ExistingTranslations({
  translations,
}: {
  translations: Story["translations"];
}) {
  const { t } = useLanguage();
  if (!translations.length) return null;
  return (
    <div className="translation-list">
      <small>{t("Already created")}:</small>
      <ul>
        {translations.map((item) => (
          <li key={item._id}>
            <Link href={`/books/${item._id}`}>
              {languageName(item.language)} · {item.title}
              {item.status !== "ready" ? ` (${t("In progress")})` : ""} →
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TranslateButton({
  story,
  disabled = false,
}: {
  story: Story;
  disabled?: boolean;
}) {
  const { t, lang } = useLanguage();
  const options = useQuery(api.billing.options, {});
  const open = useAction(api.checkout.open);
  const modal = useRef<HTMLDialogElement>(null);
  const { notice, run } = useTask();
  const [pending, setPending] = useState(false);
  const { book, pendingPlan, pendingTargetLanguage, buyer, canCancelCheckout } =
    story;
  const isPending = pendingPlan === "language";
  const [target, setTarget] = useState<BookLanguage>(() =>
    defaultTarget(book.language, story.translations),
  );
  if (!options?.enabled || !isPaid(book.edition)) return null;
  const choices = languageEntries.filter(
    ([code]) => !sameLanguage(code, book.language),
  );
  const selected: BookLanguage =
    isPending && pendingTargetLanguage && isBookLanguage(pendingTargetLanguage)
      ? pendingTargetLanguage
      : choices.some(([code]) => code === target)
        ? target
        : (choices[0]?.[0] ?? "en");
  const canPay = options.checkout === "live" || options.checkout === "sandbox";
  const title = isPending ? t("Finish checkout") : t("Translate this book");

  function checkout(cancel = false) {
    run(async () => {
      setPending(true);
      try {
        const url = await open({
          bookId: book._id,
          plan: "language",
          targetLanguage: selected,
          cancel,
          locale: lang,
        });
        if (url) {
          window.location.assign(url);
          window.addEventListener("pageshow", () => setPending(false), {
            once: true,
          });
        } else {
          setPending(false);
          modal.current?.close();
        }
      } catch (error) {
        setPending(false);
        throw error;
      }
    });
  }

  return (
    <div className="purchase-tools">
      {isPending && !buyer && !canCancelCheckout ? (
        <small>{t("Another member started the checkout for this book.")}</small>
      ) : (
        <button
          type="button"
          className={isPending ? "primary" : undefined}
          disabled={disabled || pending}
          onClick={() => modal.current?.showModal()}
        >
          <Languages size={16} />
          {isPending
            ? `${t("Finish checkout")} · ${languageName(selected)}`
            : t("Another language")}
        </button>
      )}
      <dialog
        ref={modal}
        className="purchase-dialog"
        aria-label={title}
        closedby={pending ? "none" : "closerequest"}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <div className="row">
          <span className="kicker">
            {t("Another language")} · {price("language", lang)}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("Close")}
            disabled={pending}
            onClick={() => modal.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <h2>{title}</h2>
        <p>
          {t(
            "We translate your current text, paint a new cover and create a new editable book and PDF. Later edits stay separate.",
          )}
        </p>
        <ExistingTranslations translations={story.translations} />
        {!isPending && (
          <label>
            {t("Target language")}
            <select
              value={selected}
              disabled={pending}
              onChange={(event) => {
                const value = event.target.value;
                if (isBookLanguage(value)) setTarget(value);
              }}
            >
              {choices.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {(!isPending || buyer) && (
          <button
            type="button"
            className="offer"
            disabled={disabled || pending || !canPay}
            aria-busy={pending}
            onClick={() => checkout(false)}
          >
            <span>
              <strong>{languageName(selected)}</strong>
              <small>{t("Another language")}</small>
            </span>
            <b>{price("language", lang)}</b>
            {pending ? (
              <LoaderCircle size={18} aria-hidden="true" />
            ) : (
              <ArrowRight size={18} />
            )}
          </button>
        )}
        {isPending && !buyer && (
          <p>{t("Another member started the checkout for this book.")}</p>
        )}
        {isPending && canCancelCheckout && (
          <button
            type="button"
            disabled={pending}
            onClick={() => checkout(true)}
          >
            {t("Cancel checkout")}
          </button>
        )}
        <p>{t("One payment. Tax included. No subscription.")}</p>
        {options.checkout === "unavailable" && (
          <small>{t("Checkout is temporarily unavailable.")}</small>
        )}
        {options.checkout === "sandbox" && (
          <small>{t("Stripe sandbox · Test payments only.")}</small>
        )}
        {!pending && notice}
      </dialog>
    </div>
  );
}

export function TranslateCard({
  story,
  disabled = false,
}: {
  story: Story;
  disabled?: boolean;
}) {
  const { t, lang } = useLanguage();
  const options = useQuery(api.billing.options, {});
  const open = useAction(api.checkout.open);
  const { notice, run } = useTask();
  const [pending, setPending] = useState(false);
  const { book, pendingPlan, pendingTargetLanguage, buyer, canCancelCheckout } =
    story;
  const isPending = pendingPlan === "language";
  const [target, setTarget] = useState<BookLanguage>(() =>
    defaultTarget(book.language, story.translations),
  );
  if (!options?.enabled || !isPaid(book.edition)) return null;
  const choices = languageEntries.filter(
    ([code]) => !sameLanguage(code, book.language),
  );
  const selected: BookLanguage =
    isPending && pendingTargetLanguage && isBookLanguage(pendingTargetLanguage)
      ? pendingTargetLanguage
      : choices.some(([code]) => code === target)
        ? target
        : (choices[0]?.[0] ?? "en");
  const canPay = options.checkout === "live" || options.checkout === "sandbox";

  function checkout(cancel = false) {
    run(async () => {
      setPending(true);
      try {
        const url = await open({
          bookId: book._id,
          plan: "language",
          targetLanguage: selected,
          cancel,
          locale: lang,
        });
        if (url) {
          window.location.assign(url);
          window.addEventListener("pageshow", () => setPending(false), {
            once: true,
          });
        } else {
          setPending(false);
        }
      } catch (error) {
        setPending(false);
        throw error;
      }
    });
  }

  return (
    <div className="export-option">
      <h3>
        {t("Another language")} · {price("language", lang)}
      </h3>
      <p>
        {t(
          "We translate your current text, paint a new cover and create a new editable book and PDF. Later edits stay separate.",
        )}
      </p>
      <ExistingTranslations translations={story.translations} />
      {!isPending && (
        <label>
          {t("Target language")}
          <select
            value={selected}
            disabled={disabled || pending}
            onChange={(event) => {
              const value = event.target.value;
              if (isBookLanguage(value)) setTarget(value);
            }}
          >
            {choices.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {isPending && !buyer && !canCancelCheckout ? (
        <small>{t("Another member started the checkout for this book.")}</small>
      ) : (
        <>
          {(!isPending || buyer) && (
            <button
              type="button"
              disabled={
                disabled || pending || !canPay || (!!pendingPlan && !isPending)
              }
              onClick={() => checkout(false)}
            >
              {isPending
                ? `${t("Finish checkout")} · ${languageName(selected)}`
                : `${t("Translate book")} · ${price("language", lang)}`}
            </button>
          )}
          {isPending && canCancelCheckout && (
            <button
              type="button"
              disabled={pending}
              onClick={() => checkout(true)}
            >
              {t("Cancel checkout")}
            </button>
          )}
        </>
      )}
      {options.checkout === "unavailable" && (
        <small>{t("Checkout is temporarily unavailable.")}</small>
      )}
      {options.checkout === "sandbox" && (
        <small>{t("Stripe sandbox · Test payments only.")}</small>
      )}
      {!pending && notice}
    </div>
  );
}
