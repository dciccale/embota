"use client";
import { api } from "@embota/backend/api";
import { useAction, useMutation } from "convex/react";
import { Art, type Story, useAssets, useTask } from "./studio";
export function Characters({ book, characters }: Story) {
  const act = useMutation(api.books.characters),
    reference = useAction(api.assets.reference);
  const sheet = characters.find((c) => c.sheetImageKey)?.sheetImageKey;
  const urls = useAssets(book._id, [sheet]);
  const { run, notice, busy } = useTask();
  return (
    <div className="columns">
      <div>
        <Art url={sheet && urls[sheet]} alt="Character reference sheet" />
        <h3>{book.styleSheet?.artStyle}</h3>
        <p>{book.styleSheet?.world}</p>
        <p>{book.styleSheet?.palette.join(" · ")}</p>
        <details>
          <summary>Read narration</summary>
          <p className="prose">{book.narration}</p>
        </details>
      </div>
      <form
        className="stack card"
        onSubmit={(e) => {
          e.preventDefault();
          const inputs = new FormData(e.currentTarget);
          const approve =
            e.nativeEvent instanceof SubmitEvent &&
            e.nativeEvent.submitter?.getAttribute("name") === "approve";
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
        <h2>Meet your cast</h2>
        {characters.map((c) => (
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
              Your design changes
              <textarea
                name={`note:${c.slug}`}
                rows={2}
                maxLength={500}
                defaultValue={c.artNote ?? ""}
                placeholder="Keep the outfit but make the scarf blue"
              />
            </label>
            <label>
              Optional reference · PNG or JPEG under 900 KB
              <input
                type="file"
                accept="image/png,image/jpeg"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file)
                    run(async () => {
                      if (file.size > 900000)
                        throw Error("Choose a smaller photo.");
                      await reference({
                        bookId: book._id,
                        characterId: c._id,
                        bytes: await file.arrayBuffer(),
                      });
                    });
                }}
              />
            </label>
            {c.referencePhotoKey && <small>Reference saved</small>}
          </div>
        ))}
        <small>
          Redraw the sheet after changing a description, design note or photo.
        </small>
        {notice}
        <button type="submit" disabled={busy || book.redraws === 0}>
          Redraw character sheet {book.edition ? "· 1 redraw" : ""}
        </button>
        <button
          type="submit"
          name="approve"
          className="primary"
          disabled={busy}
        >
          Approve &amp; review storyboard
        </button>
      </form>
    </div>
  );
}
