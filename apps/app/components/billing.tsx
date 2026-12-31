"use client";
import { api } from "@embota/backend/api";
import {
  bookPlans,
  isPaid,
  type Offer,
  offers,
  type Pack,
  packs,
  price,
} from "@embota/backend/catalog";
import { compositionLabels } from "@embota/world-stories";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowRight, LoaderCircle, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { useLanguage } from "@/components/language";
import { type Story, useTask } from "./studio";
import { TranslateButton } from "./translate-book";

export function Billing({
  story,
  disabled = false,
}: {
  story: Story;
  disabled?: boolean;
}) {
  const { t, lang, label } = useLanguage();
  const options = useQuery(api.billing.options, {});
  const start = useMutation(api.billing.preview),
    open = useAction(api.checkout.open);
  const illustrate = useMutation(api.billing.illustrateSample);
  const modal = useRef<HTMLDialogElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const [dialog, setDialog] = useState<"plans" | "preview" | null>(null);
  const { busy, notice, run } = useTask();
  const { book, pendingPlan, buyer, canCancelCheckout } = story;
  const { edition, status, _id: bookId } = book;
  if (!options || !edition) return null;
  const planned = status === "plan_ready";
  const draft = status === "draft" && !pendingPlan;
  const available =
    edition === "unpaid" || planned || status === "preview_ready";
  if (pendingPlan === "language")
    return <TranslateButton story={story} disabled={disabled} />;
  if (isPaid(edition) && !pendingPlan) return <PackShop disabled={disabled} />;
  if (!available && !pendingPlan) return null;
  if (!options.generationReady && !pendingPlan)
    return (
      <p role="status">
        {t(
          "Book generation is temporarily unavailable. You can still edit your draft.",
        )}
      </p>
    );
  const canPay = options.checkout === "live" || options.checkout === "sandbox";
  const trial =
    story.creator &&
    !pendingPlan &&
    (planned || (edition === "unpaid" && !options.used));
  const plans: Offer[] = pendingPlan
    ? [pendingPlan]
    : bookPlans.filter((id) => id !== "mini" && offers[id].onSale);
  const title = pendingPlan ? t("Finish checkout") : t("Choose your plan");
  function checkout(plan: Offer, cancel = false) {
    run(async () => {
      const url = await open({ bookId, plan, cancel, locale: lang });
      if (url) window.location.assign(url);
      else modal.current?.close();
    });
  }
  return (
    <div className="purchase-tools">
      {trial && options.verified && (
        <button
          type="button"
          className="primary"
          disabled={busy || disabled}
          onClick={() => {
            setDialog("preview");
            previewDialog.current?.showModal();
          }}
        >
          <Sparkles size={17} />
          {planned ? t("Illustrate my sample") : t("Plan my book for free")}
        </button>
      )}
      {!canPay && !pendingPlan ? (
        <small>{t("Checkout is temporarily unavailable.")}</small>
      ) : !pendingPlan || buyer || canCancelCheckout ? (
        <button
          type="button"
          className={trial && options.verified ? "edition-link" : "primary"}
          disabled={busy || disabled}
          onClick={() => {
            setDialog("plans");
            modal.current?.showModal();
          }}
        >
          {draft ? t("See paid plans") : title}
          <ArrowRight size={16} />
        </button>
      ) : (
        <small>{t("Another member started the checkout for this book.")}</small>
      )}
      {trial && !options.verified && (
        <small>{t("Verify your email for an illustrated preview.")}</small>
      )}
      {!dialog && notice}
      <dialog
        ref={previewDialog}
        className="purchase-dialog"
        aria-labelledby="preview-title"
        onClose={() => setDialog(null)}
      >
        <span className="kicker">{t("One free preview · No card needed")}</span>
        <h2 id="preview-title">
          {planned
            ? t("Happy with your story and cast?")
            : t("Ready to plan your book?")}
        </h2>
        {planned ? (
          <>
            <p>
              {t("We’ll draw your character sheet and")}{" "}
              {book.targetPageCount === 1
                ? t("one page")
                : t("the first two pages")}{" "}
              {t("in")} {label(book.artStylePreset)}{" "}
              {t(
                "using your saved design notes. This is the illustration step of your free preview.",
              )}
            </p>
            <p>
              {t(
                "The illustrated layouts will be fixed. You can still edit dialogue and leave notes for the artwork. You can redraw these same sample pages once for free.",
              )}
            </p>
          </>
        ) : (
          <>
            <p>
              {book.keepNarration
                ? t(
                    "The team will arrange your manuscript across the pages, keeping your wording.",
                  )
                : t(
                    "The team will turn your idea into a story with narration and dialogue.",
                  )}{" "}
              {t("You’ll see a rough layout for every page.")}
            </p>
            <div className="plan-summary">
              <strong>
                {book.draftTitle || t("The team will choose a title")}
              </strong>
              <span>
                {book.targetPageCount}{" "}
                {book.targetPageCount === 1 ? t("page") : t("pages")}{" "}
                {t("· Age")} {book.ageGroup} ·{" "}
                {new Intl.DisplayNames([lang], { type: "language" }).of(
                  book.language,
                )}
              </span>
              <span>
                {label(book.artStylePreset)} ·{" "}
                {label(compositionLabels[book.composition ?? "auto"])} ·{" "}
                {t(book.aspectRatio)}
              </span>
            </div>
            <p>
              <strong>
                {t("Confirming uses your account’s one free preview.")}
              </strong>{" "}
              {t(
                "Your original text, title and book settings will be fixed. You can edit the words, layouts and character notes before asking for",
              )}{" "}
              {book.targetPageCount === 1
                ? t("one illustrated page")
                : t("the first two illustrated pages")}{" "}
              {t("for free.")}
            </p>
          </>
        )}
        <div className="row">
          <button
            type="button"
            disabled={busy}
            onClick={() => previewDialog.current?.close()}
          >
            {t("Keep editing")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || disabled || !trial}
            onClick={() =>
              run(async () => {
                if (planned)
                  await illustrate({ bookId, revision: book.revision });
                else await start({ bookId });
                previewDialog.current?.close();
              })
            }
          >
            {planned ? t("Draw my sample") : t("Prepare my storyboard")}
          </button>
        </div>
        {dialog === "preview" && notice}
      </dialog>
      <dialog
        ref={modal}
        className="purchase-dialog"
        aria-label={title}
        onClose={() => setDialog(null)}
      >
        <div className="row">
          <span className="kicker">{t("Book plans")}</span>
          <button
            className="icon-btn"
            type="button"
            disabled={busy}
            aria-label={t("Close plans")}
            onClick={() => modal.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <h2>{title}</h2>
        <p>
          <strong>{t("One payment per book. No subscription.")}</strong>
        </p>
        {draft && (
          <p>
            {trial &&
              options.verified &&
              t(
                "You can close this window and plan your book for free first. ",
              )}
            {t(
              "Selecting a plan opens Stripe checkout. You pay only when you confirm there.",
            )}
          </p>
        )}
        {available && (
          <p>
            {edition === "unpaid"
              ? t(
                  "After payment we’ll use your saved story, title and book settings to design the characters.",
                )
              : planned || book.sheetNeedsUpdate
                ? t(
                    "We’ll keep your page edits and draw the cast using your latest design notes.",
                  )
                : t("We’ll keep your character sheet and page edits.")}{" "}
            {t(
              "You’ll review the characters and storyboard before we make the final illustrations.",
            )}
          </p>
        )}
        {plans.map((plan) => {
          const offer = offers[plan];
          if (!offer.onSale || !("pages" in offer)) return null;
          const tooLong = book.targetPageCount > offer.pages;
          const details =
            lang === "es"
              ? `Portada y hasta ${offer.pages} páginas · ${offer.redraws} redibujos`
              : `Cover and up to ${offer.pages} pages · ${offer.redraws} redraws`;
          return (
            <button
              type="button"
              className="offer"
              disabled={busy || !canPay || tooLong || (!!pendingPlan && !buyer)}
              key={plan}
              onClick={() => checkout(plan)}
            >
              <span>
                <strong>{offer.name}</strong>
                <small>
                  {tooLong
                    ? lang === "es"
                      ? `Tu cuento tiene ${book.targetPageCount} páginas. ${offer.name} admite hasta ${offer.pages}.`
                      : `Your story has ${book.targetPageCount} pages. ${offer.name} has up to ${offer.pages}.`
                    : details}
                </small>
                {!tooLong && offer.print && (
                  <small>{t("Includes a print-shop PDF.")}</small>
                )}
              </span>
              <b>{price(plan, lang)}</b>
              <ArrowRight size={18} />
            </button>
          );
        })}
        <p>
          {t(
            "Tax included. You can print any PDF at home. We don’t send a printed book.",
          )}
        </p>
        {pendingPlan && !buyer && (
          <p>{t("Another member started the checkout for this book.")}</p>
        )}
        {pendingPlan && canCancelCheckout && (
          <button
            type="button"
            disabled={busy}
            onClick={() => checkout(pendingPlan, true)}
          >
            {t("Cancel checkout & keep editing")}
          </button>
        )}
        {dialog === "plans" && notice}
        <small>
          {options.checkout === "sandbox" &&
            t("Stripe sandbox · Test payments only.")}{" "}
          <a
            href={lang === "es" ? "/es/precios" : "/pricing"}
            target="_blank"
            rel="noreferrer"
          >
            {t("Compare plans ↗")}
          </a>
        </small>
      </dialog>
    </div>
  );
}

export function redrawSummary(story: Story, lang: "es" | "en") {
  const count = story.book.redraws ?? 0;
  return lang === "es"
    ? `Se usará un redibujo. Quedan ${count} en este cuento y ${story.packBalance} en tus packs. Primero se usan los del cuento.`
    : `This uses one redraw. You have ${count} left in this book and ${story.packBalance} in your packs. We use the book’s redraws first.`;
}

export function PackShop({ disabled = false }: { disabled?: boolean }) {
  const { lang, t } = useLanguage();
  const options = useQuery(api.billing.options, {});
  const modal = useRef<HTMLDialogElement>(null);
  const open = useAction(api.checkout.open);
  const { notice, run } = useTask();
  const [pending, setPending] = useState<Pack>();
  if (!options?.enabled) return null;
  const title = t("Redraw packs");
  function checkout(plan: Pack) {
    run(async () => {
      setPending(plan);
      try {
        const url = await open({ plan, locale: lang });
        if (!url) throw new Error(t("Checkout is temporarily unavailable."));
        window.location.assign(url);
        // Keep the dialog locked through navigation, then unlock on browser Back.
        window.addEventListener("pageshow", () => setPending(undefined), {
          once: true,
        });
      } catch (error) {
        setPending(undefined);
        throw error;
      }
    });
  }
  return (
    <div className="purchase-tools">
      <button
        type="button"
        disabled={disabled || !!pending}
        onClick={() => modal.current?.showModal()}
      >
        {t("Additional redraws")}: {options.packBalance}
      </button>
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
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("Close")}
            disabled={!!pending}
            onClick={() => modal.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p>
          <strong>
            {t("Additional redraws")}: {options.packBalance}
          </strong>
        </p>
        <p>
          {t(
            "Use them to change a page illustration, the cover or the character sheet. They never expire, and text edits are always free.",
          )}
        </p>
        {packs.map((plan) => (
          <button
            type="button"
            className="offer"
            disabled={
              disabled || !!pending || options.checkout === "unavailable"
            }
            aria-busy={pending === plan}
            key={plan}
            onClick={() => checkout(plan)}
          >
            <span>
              <strong>
                {offers[plan].redraws} {lang === "es" ? "redibujos" : "redraws"}
              </strong>
            </span>
            <b>{price(plan, lang)}</b>
            {pending === plan ? (
              <LoaderCircle size={18} aria-hidden="true" />
            ) : (
              <ArrowRight size={18} />
            )}
          </button>
        ))}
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
