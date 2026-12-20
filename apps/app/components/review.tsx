"use client";
import { api } from "@embota/backend/api";
import { useMutation } from "convex/react";
import { Layers } from "lucide-react";
import { useState } from "react";
import { Billing } from "./billing";
import { Board, scenes } from "./board";
import { type Story, useAssets, useTask, useUnsavedChanges } from "./studio";
import { TeamDesk } from "./team-desk";

function snapshot(story: Story) {
  return {
    revision: story.book.revision,
    pages: scenes(story),
    artNotes: story.characters.map((c) => ({
      slug: c.slug,
      note: c.artNote ?? "",
    })),
  };
}

export function Review({ story }: { story: Story }) {
  const { book, pages, characters } = story;
  const [edits, set] = useState<ReturnType<typeof snapshot> | null>(null);
  const [order, reorder] = useState(false);
  const { run, busy, notice } = useTask();
  const save = useMutation(api.books.savePages);
  const sheet = characters[0]?.sheetImageKey;
  const urls = useAssets(book._id, [
    sheet,
    ...pages.map((p) => p.version?.imageKey),
  ]);
  useUnsavedChanges(!!edits);
  const data = edits ?? snapshot(story);
  const stale = !!edits && edits.revision !== book.revision;
  const locked = !!story.pendingPlan || busy;
  const empty = data.pages.find((p) =>
    p.vignettes.some((v) => !v.imageryPrompt.trim()),
  );
  if (!book.styleSheet) return <p>Loading the design…</p>;
  if (order)
    return (
      <div className="order-view">
        <div className="row">
          <h2>Arrange your story</h2>
        </div>
        <p>Move a page with its dialogue and illustrations.</p>
        <Board story={story} urls={urls} close={() => reorder(false)} />
      </div>
    );
  return (
    <>
      <div className="tools review-tools">
        <button
          type="button"
          disabled={locked || !!edits || pages.length < 2}
          onClick={() => reorder(true)}
        >
          <Layers size={16} /> Reorder pages
        </button>
        <Billing story={story} disabled={busy || !!edits} />
      </div>
      {book.status === "plan_ready" ? (
        <p className="review-intro">
          Review all four contributions before you order. Try different layouts
          and edit the words in each panel. Your illustrated sample is still
          available.
        </p>
      ) : (
        <p className="review-intro">
          The pictures are samples. Your words update immediately.{" "}
          {book.sheetNeedsUpdate
            ? "We’ll draw your updated cast after checkout."
            : "We’ll keep your character sheet unless you request changes."}
        </p>
      )}
      <TeamDesk
        pages={data.pages}
        cast={characters.map((c, i) => ({
          ...c,
          artNote: data.artNotes[i]?.note,
        }))}
        palette={book.styleSheet}
        ratio={book.aspectRatio}
        locked={locked}
        brief={book.userPrompt}
        original={book.firstDraft}
        narration={book.narration}
        sheet={sheet && urls[sheet]}
        images={pages.map(
          (p) => (p.version && urls[p.version.imageKey]) || undefined,
        )}
        illustrated={pages.map((p) => !!p.activeVersionId)}
        updatePage={(i, p) =>
          set({
            ...data,
            pages: data.pages.map((old, j) =>
              j === i ? { ...p, id: old.id } : old,
            ),
          })
        }
        updateNote={(slug, note) =>
          set({
            ...data,
            artNotes: data.artNotes.map((n) =>
              n.slug === slug ? { slug, note } : n,
            ),
          })
        }
      />
      {edits && (
        <div className="bar row review-save">
          <div role="status">
            {stale
              ? "This book changed elsewhere. Discard these edits to load the latest version."
              : empty
                ? `Add illustration notes to every panel on page ${empty.pageNumber}.`
                : "Save your edits before continuing."}
            {notice}
          </div>
          <div className="cluster">
            <button type="button" disabled={busy} onClick={() => set(null)}>
              Discard edits
            </button>
            <button
              type="button"
              className="primary"
              disabled={locked || stale || !!empty}
              onClick={() =>
                run(async () => {
                  await save({ bookId: book._id, ...edits });
                  set(null);
                })
              }
            >
              Save changes
            </button>
          </div>
        </div>
      )}
    </>
  );
}
