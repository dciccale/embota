"use client";
import { api } from "@embota/backend/api";
import { useAction, useMutation } from "convex/react";
import { useLanguage } from "@/components/language";
import { redrawSummary } from "./billing";
import { useConfirmation } from "./confirmation";
import { Art, type Story, useAssets, useTask } from "./studio";
export function CharacterFields({
  story: { book, characters },
  disabled,
  needsRedraw = false,
  removable = false,
  run,
}: {
  story: Story;
  disabled: boolean;
  needsRedraw?: boolean;
  removable?: boolean;
  run: ReturnType<typeof useTask>["run"];
}) {
  const { t } = useLanguage();
  const reference = useAction(api.assets.reference);
  return characters.map((c) => (
    <div key={c._id}>
      <label>
        {c.name}
        <textarea
          name={c.slug}
          rows={4}
          defaultValue={c.description}
          maxLength={1000}
          required
        />
      </label>
      <label>
        {t("Your design changes")}
        <textarea
          name={`note:${c.slug}`}
          rows={2}
          maxLength={500}
          defaultValue={c.artNote ?? ""}
          placeholder={t("Keep the outfit but make the scarf blue")}
        />
      </label>
      <label>
        {t("Optional reference · PNG or JPEG under 900 KB")}
        <input
          type="file"
          accept="image/png,image/jpeg"
          disabled={disabled || needsRedraw}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file)
              run(async () => {
                if (file.size > 900000)
                  throw Error(t("Choose a smaller photo."));
                await reference({
                  bookId: book._id,
                  characterId: c._id,
                  bytes: await file.arrayBuffer(),
                });
              });
          }}
        />
      </label>
      {needsRedraw && (
        <small>{t("You need a redraw to use a new photo.")}</small>
      )}
      {c.referencePhotoKey && <small>{t("Reference saved")}</small>}
      {removable && c.referencePhotoKey && (
        <label key={c.referencePhotoKey}>
          <input type="checkbox" name={`remove:${c.slug}`} />{" "}
          {t("Draw this character without the photo")}
        </label>
      )}
    </div>
  ));
}
export function Characters(story: Story) {
  const { book, characters } = story;
  const { t, lang } = useLanguage();
  const ask = useConfirmation();
  const unavailable = book.redraws === 0 && !story.packBalance;
  const act = useMutation(api.books.characters);
  const sheet = characters.find((c) => c.sheetImageKey)?.sheetImageKey;
  const asset = useAssets(book._id, [sheet]);
  const { run, notice, busy } = useTask();
  return (
    <div className="columns">
      <div>
        <Art image={asset(sheet)} alt={t("Character reference sheet")} />
        <h3>{book.styleSheet?.artStyle}</h3>
        <p>{book.styleSheet?.world}</p>
        <p>{book.styleSheet?.palette.join(" · ")}</p>
        <details>
          <summary>{t("Read narration")}</summary>
          <p className="prose">{book.narration}</p>
        </details>
      </div>
      <form
        className="stack card"
        onSubmit={async (e) => {
          e.preventDefault();
          const inputs = new FormData(e.currentTarget);
          const approve =
            e.nativeEvent instanceof SubmitEvent &&
            e.nativeEvent.submitter?.getAttribute("name") === "approve";
          if (
            !approve &&
            book.edition &&
            !(await ask({
              title: t("Redraw character sheet"),
              description: redrawSummary(story, lang),
              accept: t("Redraw character sheet"),
            }))
          )
            return;
          run(() =>
            act({
              bookId: book._id,
              approve,
              descriptions: characters.map((c) => ({
                slug: c.slug,
                description: String(inputs.get(c.slug)),
                artNote: String(inputs.get(`note:${c.slug}`) ?? ""),
              })),
            }),
          );
        }}
      >
        <h2>{t("Meet your cast")}</h2>
        <CharacterFields
          story={story}
          disabled={busy}
          needsRedraw={unavailable}
          run={run}
        />
        <small>
          {t(
            "Redraw the sheet after changing a description, design note or photo.",
          )}
        </small>
        {notice}
        <button type="submit" disabled={busy || unavailable}>
          {t("Redraw character sheet")} {book.edition ? t("· 1 redraw") : ""}
        </button>
        <button
          type="submit"
          name="approve"
          className="primary"
          disabled={busy}
        >
          {t("Approve & review storyboard")}
        </button>
      </form>
    </div>
  );
}
