"use client";
import { X } from "lucide-react";
import { useRef } from "react";
import { useLanguage } from "@/components/language";

type PageNote = { caption: string; scene: string };

function divideText(text: string, pages: number) {
  const paragraphs = text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const units =
    paragraphs.length < pages
      ? paragraphs.flatMap((p) => p.split(/(?<=[.!?。！？])\s+/u))
      : paragraphs;
  const count = Math.min(units.length, pages);
  return Array.from({ length: count }, (_, i) =>
    units
      .slice(
        Math.ceil((i * units.length) / count),
        Math.ceil(((i + 1) * units.length) / count),
      )
      .join(" "),
  );
}

export function ManuscriptCaptions({
  text,
  plan,
  apply,
}: {
  text: string;
  plan: PageNote[];
  apply: (next: PageNote[]) => void;
}) {
  const { t, lang } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const lines = divideText(text, plan.length);
  if (!lines.length) return null;
  if (lines.some((line) => line.length > 180)) {
    return (
      <small>
        {t(
          "Some sections are too long to copy into opening captions (180 characters each). You can still let the team divide your manuscript into panels.",
        )}
      </small>
    );
  }
  const next = plan.map((page, i) => ({
    ...page,
    caption: lines[i] ?? page.caption,
  }));
  const replacements = next.filter(
    (page, i) => plan[i]?.caption && plan[i]?.caption !== page.caption,
  ).length;
  return (
    <div className="caption-copy">
      <small>
        {t(
          "Want specific words at the start of each page? Review how your paragraphs or sentences would fit. This step is optional.",
        )}
      </small>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        {t("Review suggested captions")}
      </button>
      <dialog
        ref={dialog}
        className="purchase-dialog caption-dialog"
        aria-labelledby="caption-heading"
      >
        <div className="row">
          <span className="kicker">{t("Review page breaks")}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("Close caption review")}
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <h2 id="caption-heading">{t("Copy these opening captions?")}</h2>
        <p>
          {t(
            "Each line goes into the first panel of its page. Your manuscript and illustration notes stay unchanged. Editing the manuscript later won’t update these captions.",
          )}
        </p>
        {replacements > 0 && (
          <p className="unsaved">
            {lang === "es"
              ? replacements === 1
                ? "Se sustituirá un texto existente."
                : `Se sustituirán ${replacements} textos existentes.`
              : `This will replace ${replacements} existing ${replacements === 1 ? "caption" : "captions"}.`}{" "}
            {t("Review the changes below.")}
          </p>
        )}
        <ol aria-label={t("Proposed captions")}>
          {lines.map((line, i) => (
            <li key={String(i + 1)}>
              <strong>
                {t("Page")} {i + 1}
              </strong>
              {plan[i]?.caption && plan[i]?.caption !== line && (
                <small>
                  {t("Replaces “")}
                  {plan[i]?.caption}”
                </small>
              )}
              <div>{line}</div>
            </li>
          ))}
        </ol>
        {lines.length < plan.length && (
          <p>
            {t("Later pages stay as they are. The team will fill any gaps.")}
          </p>
        )}
        <div className="row">
          <button type="button" onClick={() => dialog.current?.close()}>
            {t("Cancel")}
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              dialog.current?.close();
              apply(next);
            }}
          >
            {t("Copy")} {lines.length}{" "}
            {lines.length === 1 ? t("caption") : t("captions")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
