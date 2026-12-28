"use client";
import { api } from "@embota/backend/api";
import { minPages, offers } from "@embota/backend/catalog";
import { briefSchema } from "@embota/world-stories";
import { useMutation } from "convex/react";
import { Check, Info } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { CompositionPicker } from "@/components/composition";
import { useLanguage } from "@/components/language";
import type { Library } from "@/components/library";
import { useTask } from "@/components/studio";
import { BookActions, BookSteps, useStepHeading } from "./book-steps";
import { editorStorageKey } from "./mini-brief";
import { type DraftFields, StoryFields } from "./story-fields";

export function EditorForm({
  draft,
  step,
  onStep,
  library,
  billingEnabled,
}: {
  draft: DraftFields;
  step: "story" | "pages";
  onStep: (step: "story" | "pages") => void;
  library?: Library;
  billingEnabled: boolean;
}) {
  const { t, lang } = useLanguage();
  const es = lang === "es";
  const story = step === "story";
  const { heading, focusHeading } = useStepHeading();
  const [warning, setWarning] = useState("");
  const layout = draft.answers.layout;
  const coverNote = useId();
  function changeStep(next: "story" | "pages") {
    setWarning("");
    onStep(next);
    focusHeading();
  }
  const create = useMutation(api.books.create),
    router = useRouter();
  const { busy, notice, run } = useTask();
  return (
    <form
      className="card stack brief-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (story) {
          if (!draft.answers.idea.trim()) {
            setWarning(
              es ? "Escribe una idea para el cuento." : "Enter a story idea.",
            );
            return;
          }
          changeStep("pages");
          return;
        }
        setWarning("");
        const form = new FormData(event.currentTarget);
        run(async () => {
          const spec = briefSchema.parse({
            ...Object.fromEntries(form),
            ageGroup: Number(form.get("ageGroup")),
            targetPageCount: Number(form.get("targetPageCount")),
            keepNarration: form.has("keepNarration"),
          });
          if (!library) {
            const { keepNarration, targetPageCount, aspectRatio, composition } =
              spec;
            try {
              sessionStorage.setItem(
                editorStorageKey,
                JSON.stringify({
                  ...draft.answers,
                  layout: {
                    keepNarration,
                    targetPageCount,
                    aspectRatio,
                    composition,
                  },
                }),
              );
            } catch {
              setWarning(
                es
                  ? "Permite que el navegador guarde tus respuestas para iniciar sesión."
                  : "Allow browser storage to keep your answers during sign-in.",
              );
              return;
            }
            window.location.assign(
              "/app/sign-in?redirect_url=%2Fapp%2Fbooks%2Fnew",
            );
            return;
          }
          const id = await create({
            ...spec,
            workspaceId: library.workspaceId,
            reviewStoryboard: form.has("review"),
            finishing: {
              autoRepair: form.has("repair"),
              skipDrafts: !form.has("review"),
            },
          });
          router.replace(`/books/${id}`);
        });
      }}
    >
      <BookSteps story={story} second="pages" />
      <div className="editor-step" hidden={!story}>
        <StoryFields draft={draft} heading={story ? heading : undefined}>
          <ManuscriptOption checked={layout?.keepNarration} />
        </StoryFields>
      </div>
      <div className="editor-step" hidden={story}>
        <div className="book-form-title">
          <h2 tabIndex={-1} ref={story ? undefined : heading}>
            {es ? "¿Cómo serán las páginas?" : "How should the pages look?"}
          </h2>
        </div>
        <div className="fields">
          <div>
            <label>
              {t("Interior pages")}
              <input
                type="number"
                name="targetPageCount"
                aria-describedby={coverNote}
                min={minPages}
                max={offers.pro.pages}
                required
                disabled={story}
                defaultValue={layout?.targetPageCount ?? offers.plus.pages}
              />
            </label>
            <small id={coverNote} className="cover-note">
              <Check size={16} strokeWidth={2.5} aria-hidden="true" />
              {t("Cover included")}
            </small>
          </div>
          <label>
            {t("Page shape")}
            <select name="aspectRatio" defaultValue={layout?.aspectRatio}>
              <option value="landscape">{t("Landscape")}</option>
              <option value="square">{t("Square")}</option>
              <option value="portrait">{t("Portrait · A4")}</option>
            </select>
          </label>
        </div>
        <CompositionPicker initial={layout?.composition} />
        {library ? (
          <small>
            {library.personal
              ? t("This book will be private.")
              : lang === "es"
                ? `Todos los miembros de ${library.name} pueden ver y editar este libro y sus fotos de referencia.`
                : `Everyone in ${library.name} can view and edit this book and its reference photos.`}{" "}
            {billingEnabled && t("No payment is taken here.")}
          </small>
        ) : (
          <small>
            {es
              ? "Inicia sesión para guardar tu historia y editarla en tu biblioteca."
              : "Sign in to save your story and edit it in your library."}
          </small>
        )}
        {!billingEnabled && (
          <>
            <label>
              <input type="checkbox" name="review" defaultChecked />{" "}
              {t("Review the storyboard before rendering")}
            </label>
            <small>
              {t(
                "Leave this unchecked to finish the book automatically after you approve the characters.",
              )}
            </small>
            <label>
              <input type="checkbox" name="repair" defaultChecked />{" "}
              {t("Automatically correct illustration errors")}
            </label>
            <small>
              {t(
                "Automatic corrections can change up to two images per book. You can review any remaining issues in the editor.",
              )}
            </small>
          </>
        )}
        {notice}
      </div>
      {warning && <p role="alert">{warning}</p>}
      <BookActions
        busy={busy}
        back={story ? undefined : () => changeStep("story")}
        label={
          story
            ? es
              ? "Elegir páginas y formato"
              : "Choose pages and layout"
            : !library
              ? es
                ? "Iniciar sesión para crear"
                : "Sign in to start"
              : billingEnabled
                ? t("Open the editor")
                : t("Create characters")
        }
      />
    </form>
  );
}

function ManuscriptOption({ checked }: { checked?: boolean }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const title = t("How does Embota use my text?");
  return (
    <div className="manuscript-option">
      <label>
        <input type="checkbox" name="keepNarration" defaultChecked={checked} />{" "}
        {t("Use my manuscript and keep my wording")}
      </label>
      <button
        type="button"
        className="icon-btn"
        aria-label={title}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <Info size={19} aria-hidden="true" />
      </button>
      <dialog ref={dialog} className="confirmation" aria-labelledby={heading}>
        <div className="confirmation-icon">
          <Info size={24} aria-hidden="true" />
        </div>
        <h2 id={heading}>{title}</h2>
        <p>
          <strong>{t("If you check the box,")}</strong>{" "}
          {t("Embota divides your story across pages without rewriting it.")}
        </p>
        <p>
          <strong>{t("If you leave it unchecked,")}</strong>{" "}
          {t("Embota writes the story from your idea.")}
        </p>
        <p>
          {t(
            "Either way, you can later edit the text and suggest what to illustrate on each page.",
          )}
        </p>
        <div className="row">
          <button
            type="button"
            className="primary"
            onClick={() => dialog.current?.close()}
          >
            {t("Close")}
          </button>
        </div>
      </dialog>
    </div>
  );
}
