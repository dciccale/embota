"use client";
import { api } from "@embota/backend/api";
import { geometry } from "@embota/story-engine";
import { Reader } from "@embota/ui/components/reader";
import { useMutation, usePaginatedQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { Board, Fields, type Scene, scenes } from "./board";
import { Art, label, type Story, useAssets, useTask } from "./studio";

export function Preview({ scene, url }: { scene: Scene; url?: string }) {
  return (
    <span className="art">
      <Art url={url} alt={"Page " + scene.pageNumber} />
      {url &&
        scene.vignettes.map((v, i) => {
          const box = geometry(scene.layout, i);
          return v.bubbleText ? (
            <span
              key={v.vignetteId}
              className="panel"
              style={{
                left: box.x * 100 + "%",
                top: box.y * 100 + "%",
                width: box.w * 100 + "%",
                height: box.h * 100 + "%",
                justifyContent:
                  v.bubblePosition === "left"
                    ? "flex-start"
                    : v.bubblePosition === "right"
                      ? "flex-end"
                      : "center",
              }}
            >
              <span className={v.speaker ? "speech" : "caption"}>
                {v.bubbleText}
              </span>
            </span>
          ) : null;
        })}
    </span>
  );
}
function Inspector({
  story,
  page,
  url,
  close,
}: {
  story: Story;
  page: Story["pages"][number];
  url?: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [data, set] = useState(() => scenes(story));
  const [revision, setRevision] = useState(story.book.revision);
  const current = data.find((s) => s.id === page._id);
  const [instruction, edit] = useState("");
  const { book } = story,
    bookId = book._id;
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.history,
    { pageId: page._id },
    { initialNumItems: 6 },
  );
  const urls = useAssets(
    bookId,
    results.map((p) => p.imageKey),
  );
  const task = useTask(),
    save = useMutation(api.books.savePages),
    run = useMutation(api.books.run),
    select = useMutation(api.books.selectVersion);
  const ready = book.status === "ready";
  if (!current) return null;
  const saveAll = async () => {
    setRevision(await save({ bookId, revision, pages: data }));
  };
  return (
    <dialog ref={ref} onClose={close}>
      <div className="stack">
        <div className="row">
          <h2>Page {page.pageNumber}</h2>
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
        <Preview url={url} scene={current} />
        {page.version?.qaIssues.map((issue) => (
          <p className="error" key={issue}>
            {issue}
          </p>
        ))}
        <Fields
          characters={story.characters}
          scene={current}
          onChange={(scene) =>
            set(data.map((s) => (s.id === scene.id ? scene : s)))
          }
        />
        <small>
          Dialogue updates the overlay. Regenerate to apply scene changes to the
          illustration.
        </small>
        <button
          type="button"
          className="primary"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              await saveAll();
              close();
            })
          }
        >
          Save changes
        </button>
        {ready && (
          <>
            <label>
              Targeted visual fix
              <input
                value={instruction}
                onChange={(e) => edit(e.target.value)}
                placeholder="Make the wrench light blue"
                maxLength={1000}
              />
            </label>
            <button
              type="button"
              disabled={task.busy || !instruction.trim()}
              onClick={() =>
                task.run(async () => {
                  await saveAll();
                  await run({
                    bookId,
                    action: { kind: "edit", instruction, pageId: page._id },
                  });
                  close();
                })
              }
            >
              Apply visual fix
            </button>
            <div className="row">
              {(["draft", "final"] as const).map((tier) => (
                <button
                  type="button"
                  key={tier}
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () => {
                      await saveAll();
                      await run({
                        bookId,
                        action: { kind: "regenerate", tier, pageId: page._id },
                      });
                      close();
                    })
                  }
                >
                  Regenerate {tier}
                </button>
              ))}
            </div>
            <h3>Version history</h3>
            <div className="fields">
              {results.map((v) => (
                <div key={v._id}>
                  <Art
                    url={urls[v.imageKey]}
                    alt={"Version " + v.versionNumber}
                  />
                  <p>
                    v{v.versionNumber} · {v.tier} {v.editInstruction}
                  </p>
                  <button
                    type="button"
                    disabled={task.busy || v._id === page.activeVersionId}
                    onClick={() =>
                      task.run(async () => {
                        await select({ bookId, versionId: v._id });
                        close();
                      })
                    }
                  >
                    {page.activeVersionId === v._id ? "Active" : "Use version"}
                  </button>
                </div>
              ))}
            </div>
            {status === "CanLoadMore" && (
              <button type="button" onClick={() => loadMore(6)}>
                Older versions
              </button>
            )}
          </>
        )}
        {task.notice}
      </div>
    </dialog>
  );
}
export function Spreads(story: Story) {
  const { book, pages, latest } = story;
  const [selected, set] = useState<string>(),
    [board, reorder] = useState(false);
  const page = pages.find((p) => p._id === selected);
  const urls = useAssets(book._id, [
    book.coverKey,
    ...pages.map((p) => p.version?.imageKey),
    latest?.pdfKey,
  ]);
  const approve = useMutation(api.books.approve),
    run = useMutation(api.books.run);
  const task = useTask();
  const drafts = book.status === "reviewing_drafts",
    ready = book.status === "ready",
    bookId = book._id;
  if (board) return <Board story={story} close={() => reorder(false)} />;
  return (
    <>
      <Reader
        spread
        pages={[
          <div key="cover" className="leaf cover">
            <Art url={book.coverKey && urls[book.coverKey]} alt={book.title} />
          </div>,
          ...pages.map((p) => (
            <button
              type="button"
              key={p._id}
              className="leaf"
              disabled={!ready && !drafts}
              onClick={() => set(p._id)}
            >
              <Preview
                scene={{ ...p, id: p._id }}
                url={p.version ? urls[p.version.imageKey] : undefined}
              />
              <span className="badge">
                {p.pageNumber} · {label(p.status)} · {p.version?.tier}
              </span>
            </button>
          )),
        ]}
      />
      <div className="row thumbs">
        {pages.map((p) => (
          <button
            key={p._id}
            type="button"
            disabled={!ready && !drafts}
            onClick={() => set(p._id)}
          >
            {p.pageNumber} · {label(p.status)}
          </button>
        ))}
      </div>
      {book.coverIssues?.map((issue) => (
        <p className="error" key={issue}>
          Cover · {issue}
        </p>
      ))}
      {task.notice}
      <div className="row bar">
        {ready && (
          <button
            type="button"
            disabled={task.busy}
            onClick={() =>
              task.run(() => run({ bookId, action: { kind: "cover" } }))
            }
          >
            Regenerate cover
          </button>
        )}
        {(ready || drafts) && (
          <button type="button" onClick={() => reorder(true)}>
            Edit &amp; reorder pages
          </button>
        )}
        {drafts && (
          <button
            className="primary"
            type="button"
            disabled={task.busy}
            onClick={() =>
              task.run(() =>
                approve({ bookId, stage: "finals", drafts: false }),
              )
            }
          >
            Approve drafts &amp; render finals
          </button>
        )}
        {ready &&
          (["digital", "print"] as const).map((format) => (
            <button
              type="button"
              key={format}
              disabled={
                task.busy || pages.some((p) => p.version?.tier !== "final")
              }
              onClick={() =>
                task.run(() =>
                  run({ bookId, action: { kind: "export", format } }),
                )
              }
            >
              Export {format} PDF
            </button>
          ))}
        {latest?.pdfKey &&
          latest.revision === book.revision &&
          urls[latest.pdfKey] && (
            <a
              className="button primary"
              href={urls[latest.pdfKey]}
              download
              target="_blank"
              rel="noreferrer"
            >
              Download {latest.format} PDF ↗
            </a>
          )}
      </div>
      {ready && pages.some((p) => p.version?.tier === "draft") && (
        <p>Select a final version for every page to export.</p>
      )}
      {page && (ready || drafts) && (
        <Inspector
          key={page._id}
          story={story}
          page={page}
          url={page.version ? urls[page.version.imageKey] : undefined}
          close={() => set(undefined)}
        />
      )}
    </>
  );
}
