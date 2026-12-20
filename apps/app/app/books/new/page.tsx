"use client";
import { api } from "@embota/backend/api";
import { briefSchema } from "@embota/story-engine";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CompositionPicker } from "@/components/composition";
import { Studio, useTask } from "@/components/studio";
export default function Brief() {
  return (
    <Studio>
      <BookForm />
    </Studio>
  );
}
function BookForm() {
  const current = useQuery(api.workspaces.current, {});
  const billing = useQuery(api.billing.options, {});
  const create = useMutation(api.books.create),
    router = useRouter();
  const { busy, notice, run } = useTask();
  if (!current || !billing) return null;
  return (
    <section className="new-book">
      <div className="heading">
        <span className="kicker">New book</span>
        <h1>What’s your story?</h1>
        <p>
          Start with a few words or a whole manuscript. You can edit the story,
          plan each page and preview it for free.
        </p>
        <p>
          {current.personal
            ? "This book will be private."
            : `Everyone in ${current.name} can view and edit this book, including its reference photos.`}
        </p>
        <Link className="edit-link" href="/sample">
          Try editing Dandy’s story →
        </Link>
      </div>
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
          Your idea or manuscript
          <textarea
            required
            maxLength={24000}
            name="userPrompt"
            rows={6}
            placeholder="A shy dragon discovers a talent for baking…"
          />
        </label>
        <label>
          <input type="checkbox" name="keepNarration" /> Keep my narration
        </label>
        <details className="brief-details">
          <summary>Book settings and illustration style</summary>
          <div className="fields">
            <label>
              Reader age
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
              Language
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
              Interior pages
              <input
                type="number"
                name="targetPageCount"
                min={1}
                max={20}
                required
                defaultValue={10}
              />
            </label>
            <label>
              Page shape
              <select name="aspectRatio">
                <option value="landscape">Landscape</option>
                <option value="square">Square</option>
                <option value="portrait">Portrait · A4</option>
              </select>
            </label>
            <label>
              Illustration style
              <select name="artStylePreset">
                {[
                  "Gouache",
                  "Watercolor",
                  "Paper cutout",
                  "Colored pencil",
                  "Vintage comic",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <CompositionPicker />
        </details>
        {billing.enabled ? (
          <p>
            Your draft is free.{" "}
            {billing.used
              ? "You can edit and preview the text as often as you like."
              : "You can preview up to two illustrated pages once per verified account."}{" "}
            No payment is taken here.
          </p>
        ) : (
          <>
            <label>
              <input type="checkbox" name="review" defaultChecked /> Review the
              storyboard before rendering
            </label>
            <small>
              Leave this unchecked to finish the book automatically after you
              approve the characters.
            </small>
            <label>
              <input type="checkbox" name="repair" defaultChecked />{" "}
              Automatically correct illustration errors
            </label>
            <small>
              Generation uses paid AI services. Automatic corrections can add up
              to two image edits per book, about $0.14 plus review costs. You
              can inspect any remaining issues in the studio.
            </small>
          </>
        )}
        {notice}
        <button className="primary" type="submit" disabled={busy}>
          {billing.enabled ? "Open the editor →" : "Create characters →"}
        </button>
      </form>
    </section>
  );
}
