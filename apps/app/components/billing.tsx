"use client";
import { api } from "@embota/backend/api";
import { type Offer, offers, price } from "@embota/backend/catalog";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { useRef, useState } from "react";
import { type Story, useTask } from "./studio";

export function Billing({
  story,
  disabled = false,
}: {
  story: Story;
  disabled?: boolean;
}) {
  const options = useQuery(api.billing.options, {});
  const start = useMutation(api.billing.preview),
    open = useAction(api.checkout.open);
  const modal = useRef<HTMLDialogElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const [dialog, setDialog] = useState<"editions" | "preview" | null>(null);
  const { busy, notice, run } = useTask();
  const { book, pendingPlan } = story;
  const { edition, status, _id: bookId } = book;
  if (!options || !edition) return null;
  const available = edition === "unpaid" || status === "preview_ready";
  const upgrade =
    edition === "storybook" && status === "awaiting_storyboard_approval";
  const extras =
    book.redraws === 0 &&
    ["ready", "awaiting_character_approval"].includes(status);
  if (!available && !extras && !upgrade && !pendingPlan) return null;
  const trial =
    edition === "unpaid" && story.creator && !options.used && !pendingPlan;
  const plans: Offer[] = pendingPlan
    ? [pendingPlan]
    : upgrade
      ? ["upgrade"]
      : extras
        ? ["redraws"]
        : ["storybook", "studio"];
  const title = pendingPlan
    ? "Finish checkout"
    : upgrade
      ? "Review the whole book first"
      : extras
        ? "More redraws"
        : "Choose your edition";
  const description = {
    storybook:
      "A cover, all illustrated pages and both PDFs. Includes three redraws.",
    studio:
      "Everything in Storybook, plus a full illustrated draft to approve and ten redraws in total.",
    upgrade:
      "Review a full illustrated draft before final rendering. Get seven extra redraws on this book.",
    redraws:
      "Ten more illustration changes for this book. Text edits stay free.",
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
          Illustrate free preview
        </button>
      )}
      {options.owner ? (
        <button
          type="button"
          className={trial ? "" : "primary"}
          disabled={busy || disabled}
          onClick={() => {
            setDialog("editions");
            modal.current?.showModal();
          }}
        >
          {upgrade ? "Upgrade to Studio" : title}
          <ArrowRight size={16} />
        </button>
      ) : (
        <small>Only the workspace owner can purchase.</small>
      )}
      {trial && !options.verified && (
        <small>Verify your email for an illustrated preview.</small>
      )}
      {!dialog && notice}
      <dialog
        ref={previewDialog}
        className="purchase-dialog"
        aria-labelledby="preview-title"
        onClose={() => setDialog(null)}
      >
        <span className="kicker">One free preview · No card needed</span>
        <h2 id="preview-title">Ready to meet your characters?</h2>
        <p>
          We’ll use your saved story to plan the whole book, create a character
          sheet and illustrate{" "}
          {book.targetPageCount === 1 ? "one page" : "the first two pages"} in{" "}
          {book.artStylePreset}.
        </p>
        <p>
          This uses your account’s one illustrated preview. The title, story
          brief, page count and style will be fixed. You can still edit the page
          text, scene notes and page order for free.
        </p>
        <div className="row">
          <button
            type="button"
            disabled={busy}
            onClick={() => previewDialog.current?.close()}
          >
            Keep editing
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || disabled || !trial}
            onClick={() =>
              run(async () => {
                await start({ bookId });
                previewDialog.current?.close();
              })
            }
          >
            Create free preview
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
          <span className="kicker">One book · One payment</span>
          <button
            className="icon-btn"
            type="button"
            disabled={busy}
            aria-label="Close editions"
            onClick={() => modal.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <h2>{title}</h2>
        {available && (
          <p>
            {edition === "unpaid"
              ? "After payment we’ll use your saved story, title and book settings to design the characters."
              : "Your page edits carry over. We’ll draw a fresh character sheet for your approval."}{" "}
            You’ll review the characters and storyboard before we make the final
            illustrations.
          </p>
        )}
        {plans.map((plan) => (
          <button
            type="button"
            className="offer"
            disabled={busy}
            key={plan}
            onClick={() => checkout(plan)}
          >
            <span>
              <strong>{offers[plan].name}</strong>
              <small>{description[plan]}</small>
            </span>
            <b>{price(plan)}</b>
            <ArrowRight size={18} />
          </button>
        ))}
        <p>
          Text edits and PDF downloads are free. A redraw changes one image. No
          subscription.
        </p>
        {pendingPlan && (
          <button
            type="button"
            disabled={busy}
            onClick={() => checkout(pendingPlan, true)}
          >
            Cancel checkout &amp; keep editing
          </button>
        )}
        {dialog === "editions" && notice}
        <small>
          Stripe sandbox · Test payments only.{" "}
          <a href="/pricing" target="_blank" rel="noreferrer">
            Compare editions ↗
          </a>
        </small>
      </dialog>
    </div>
  );
}
