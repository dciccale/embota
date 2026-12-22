"use client";
import { api } from "@embota/backend/api";
import { type Offer, offers, price } from "@embota/backend/catalog";
import { compositionLabels } from "@embota/story-engine";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { useLanguage } from "@/components/language";
import { type Story, useTask } from "./studio";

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
  const [dialog, setDialog] = useState<"editions" | "preview" | null>(null);
  const { busy, notice, run } = useTask();
  const { book, pendingPlan } = story;
  const { edition, status, _id: bookId } = book;
  if (!options || !edition) return null;
  const planned = status === "plan_ready";
  const draft = status === "draft" && !pendingPlan;
  const available =
    edition === "unpaid" || planned || status === "preview_ready";
  const upgrade =
    edition === "storybook" && status === "awaiting_storyboard_approval";
  const extras =
    book.redraws === 0 &&
    ["ready", "awaiting_character_approval"].includes(status);
  if (!available && !extras && !upgrade && !pendingPlan) return null;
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
    : upgrade
      ? ["upgrade"]
      : extras
        ? ["redraws"]
        : ["storybook", "studio"];
  const title = pendingPlan
    ? t("Finish checkout")
    : upgrade
      ? t("Review the whole book first")
      : extras
        ? t("More redraws")
        : t("Choose your edition");
  const description = {
    storybook: t(
      "A cover, all illustrated pages and both PDFs. Includes three redraws.",
    ),
    studio: t(
      "Everything in Storybook, plus a full illustrated draft to approve and ten redraws in total.",
    ),
    upgrade: t(
      "Review a full illustrated draft before final rendering. Get seven extra redraws on this book.",
    ),
    redraws: t(
      "Ten more illustration changes for this book. Text edits stay free.",
    ),
  };
  function checkout(plan: Offer, cancel = false) {
    run(async () => {
      const url = await open({ bookId, plan, cancel });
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
      ) : options.owner ? (
        <button
          type="button"
          className={trial && options.verified ? "edition-link" : "primary"}
          disabled={busy || disabled}
          onClick={() => {
            setDialog("editions");
            modal.current?.showModal();
          }}
        >
          {upgrade
            ? t("Upgrade to Studio")
            : draft
              ? t("See paid editions")
              : title}
          <ArrowRight size={16} />
        </button>
      ) : (
        <small>{t("Only the workspace owner can purchase.")}</small>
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
          <span className="kicker">{t("One book · One payment")}</span>
          <button
            className="icon-btn"
            type="button"
            disabled={busy}
            aria-label={t("Close editions")}
            onClick={() => modal.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <h2>{title}</h2>
        {draft && (
          <p>
            {trial &&
              options.verified &&
              t(
                "You can close this window and plan your book for free first. ",
              )}
            {t(
              "Selecting an edition opens Stripe checkout. You pay only when you confirm there.",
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
        {plans.map((plan) => (
          <button
            type="button"
            className="offer"
            disabled={busy || !canPay}
            key={plan}
            onClick={() => checkout(plan)}
          >
            <span>
              <strong>{t(offers[plan].name)}</strong>
              <small>{description[plan]}</small>
            </span>
            <b>{price(plan, lang)}</b>
            <ArrowRight size={18} />
          </button>
        ))}
        <p>
          {t(
            "Text edits and PDF downloads are free. A redraw changes one image. No subscription.",
          )}
        </p>
        {pendingPlan && (
          <button
            type="button"
            disabled={busy}
            onClick={() => checkout(pendingPlan, true)}
          >
            {t("Cancel checkout & keep editing")}
          </button>
        )}
        {dialog === "editions" && notice}
        <small>
          {options.checkout === "sandbox" &&
            t("Stripe sandbox · Test payments only.")}{" "}
          <a
            href={lang === "es" ? "/es/precios" : "/pricing"}
            target="_blank"
            rel="noreferrer"
          >
            {t("Compare editions ↗")}
          </a>
        </small>
      </dialog>
    </div>
  );
}
