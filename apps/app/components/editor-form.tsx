"use client";
import { api } from "@embota/backend/api";
import { offers } from "@embota/backend/catalog";
import { briefSchema } from "@embota/story-engine";
import { useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CompositionPicker } from "@/components/composition";
import { useLanguage } from "@/components/language";
import type { Library } from "@/components/library";
import { useTask } from "@/components/studio";
import { StylePicker } from "@/components/style-picker";

export function EditorForm({
  library,
  billingEnabled,
}: {
  library: Library;
  billingEnabled: boolean;
}) {
  const { t, lang } = useLanguage();
  const [style, setStyle] = useState("Gouache");
  const create = useMutation(api.books.create),
    router = useRouter();
  const { busy, notice, run } = useTask();
  return (
    <form
      className="card stack brief-form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(async () => {
          const spec = briefSchema.parse({
            ...Object.fromEntries(form),
            ageGroup: Number(form.get("ageGroup")),
            targetPageCount: Number(form.get("targetPageCount")),
            keepNarration: form.has("keepNarration"),
          });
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
      <div className="book-form-title">
        <h2>{t("What’s your story?")}</h2>
        <p>
          {lang === "es"
            ? "Cuéntanos la idea en unas frases o pega el cuento que ya has escrito."
            : "Describe your idea in a few sentences or paste a story you’ve already written."}
        </p>
      </div>
      <label>
        {t("Your idea or manuscript")}
        <textarea
          required
          maxLength={24000}
          name="userPrompt"
          rows={4}
          placeholder={t("A shy dragon discovers a talent for baking…")}
        />
      </label>
      <label>
        <input type="checkbox" name="keepNarration" />{" "}
        {t("Use my manuscript and keep my wording")}
      </label>
      <details className="brief-details">
        <summary>{t("Book settings and illustration style")}</summary>
        <div className="fields">
          <label>
            {t("Reader age")}
            <input
              type="number"
              name="ageGroup"
              min={1}
              max={8}
              required
              defaultValue={5}
            />
          </label>
          <label>
            {t("Book language")}
            <select name="language" defaultValue={lang}>
              <option value="en">English</option>
              <option value="es">Español</option>
              <option value="fr">Français</option>
              <option value="de">Deutsch</option>
              <option value="it">Italiano</option>
              <option value="pt">Português</option>
              <option value="ca">Català</option>
            </select>
          </label>
          <label>
            {t("Interior pages")}
            <input
              type="number"
              name="targetPageCount"
              min={1}
              max={offers.pro.pages}
              required
              defaultValue={offers.plus.pages}
            />
          </label>
          <label>
            {t("Page shape")}
            <select name="aspectRatio">
              <option value="landscape">{t("Landscape")}</option>
              <option value="square">{t("Square")}</option>
              <option value="portrait">{t("Portrait · A4")}</option>
            </select>
          </label>
        </div>
        <StylePicker value={style} onChange={setStyle} />
        <CompositionPicker />
      </details>
      <small>
        {library.personal
          ? t("This book will be private.")
          : lang === "es"
            ? `Todos los miembros de ${library.name} pueden ver y editar este libro y sus fotos de referencia.`
            : `Everyone in ${library.name} can view and edit this book and its reference photos.`}{" "}
        {billingEnabled && t("No payment is taken here.")}
      </small>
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
      <button className="primary" type="submit" disabled={busy}>
        {billingEnabled ? t("Open the editor →") : t("Create characters →")}
      </button>
    </form>
  );
}
