"use client";
import { api } from "@embota/backend/api";
import { offers } from "@embota/backend/catalog";
import { briefSchema } from "@embota/story-engine";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CompositionPicker } from "@/components/composition";
import { useLanguage } from "@/components/language";
import { OpeningBook } from "@/components/opening-book";
import { Studio, useTask } from "@/components/studio";

function BriefHeading({ privacy }: { privacy?: string }) {
  const { t } = useLanguage();
  return (
    <div className="heading">
      <span className="kicker">{t("New book")}</span>
      <h1>{t("What’s your story?")}</h1>
      <p>
        {t(
          "Describe your idea and the storyteller will write the story. If you’ve already written it, paste your manuscript and choose to keep your wording.",
        )}
      </p>
      {privacy && <p>{privacy}</p>}
      <Link className="edit-link" href="/sample">
        {t("Try editing Dandy’s story →")}
      </Link>
    </div>
  );
}

function BriefLoading() {
  const { t } = useLanguage();
  return (
    <section className="new-book">
      <BriefHeading />
      <div className="card">
        <OpeningBook>{t("Opening the editor…")}</OpeningBook>
      </div>
    </section>
  );
}

export default function Brief() {
  return (
    <Studio fallback={<BriefLoading />}>
      <BookForm />
    </Studio>
  );
}
function BookForm() {
  const { t, lang, label } = useLanguage();
  const current = useQuery(api.workspaces.current, {});
  const billing = useQuery(api.billing.options, {});
  const create = useMutation(api.books.create),
    router = useRouter();
  const { busy, notice, run } = useTask();
  if (!current || !billing) return <BriefLoading />;
  return (
    <section className="new-book">
      <BriefHeading
        privacy={
          current.personal
            ? t("This book will be private.")
            : lang === "es"
              ? `Todos los miembros de ${current.name} pueden ver y editar este libro y sus fotos de referencia.`
              : `Everyone in ${current.name} can view and edit this book, including its reference photos.`
        }
      />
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
              workspaceId: current.workspaceId,
              reviewStoryboard: form.has("review"),
              finishing: {
                autoRepair: form.has("repair"),
                skipDrafts: !form.has("review"),
              },
            });
            router.replace("/books/" + id);
          });
        }}
      >
        <label>
          {t("Your idea or manuscript")}
          <textarea
            required
            maxLength={24000}
            name="userPrompt"
            rows={6}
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
              <select name="language">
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
            <label>
              {t("Illustration style")}
              <select name="artStylePreset">
                {[
                  "Gouache",
                  "Watercolor",
                  "Paper cutout",
                  "Colored pencil",
                  "Vintage comic",
                ].map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <CompositionPicker />
        </details>
        {billing.enabled ? (
          <p>
            {t("Your draft is free.")}{" "}
            {billing.used
              ? t("You can edit and preview the text as often as you like.")
              : t(
                  "In the editor, you can confirm a free plan for one book per verified account. It includes up to two sample illustrations.",
                )}{" "}
            {t("No payment is taken here.")}
          </p>
        ) : (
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
                "Generation uses paid AI services. Automatic corrections can add up to two image edits per book, about $0.14 plus review costs. You can inspect any remaining issues in the studio.",
              )}
            </small>
          </>
        )}
        {notice}
        <button className="primary" type="submit" disabled={busy}>
          {billing.enabled ? t("Open the editor →") : t("Create characters →")}
        </button>
      </form>
    </section>
  );
}
