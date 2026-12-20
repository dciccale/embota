"use client";
import { api } from "@embota/backend/api";
import { geometry } from "@embota/story-engine";
import { Reader } from "@embota/ui/components/reader";
import { useMutation, usePaginatedQuery } from "convex/react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePenLine,
  History,
  Layers,
  Palette,
} from "lucide-react";
import { useState } from "react";
import { Billing } from "./billing";
import { Board, Fields, type Scene, scenes } from "./board";
import {
  Art,
  type Story,
  useAssets,
  useTask,
  useUnsavedChanges,
} from "./studio";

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

function Versions({
  story,
  page,
}: {
  story: Story;
  page: Story["pages"][number];
}) {
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.history,
    { pageId: page._id },
    { initialNumItems: 6 },
  );
  const urls = useAssets(
    story.book._id,
    results.map((v) => v.imageKey),
  );
  const task = useTask(),
    select = useMutation(api.books.selectVersion);
  return (
    <details className="versions">
      <summary>
        <History size={16} /> Version history
      </summary>
      <p>Restore an earlier illustration for free.</p>
      {results.map((v) => (
        <button
          type="button"
          key={v._id}
          disabled={task.busy || v._id === page.activeVersionId}
          onClick={() =>
            task.run(() => select({ bookId: story.book._id, versionId: v._id }))
          }
        >
          <Art url={urls[v.imageKey]} alt={"Version " + v.versionNumber} />v
          {v.versionNumber} · {v.tier}{" "}
          {v._id === page.activeVersionId ? "· Current" : "· Restore"}
        </button>
      ))}
      {status === "CanLoadMore" && (
        <button type="button" onClick={() => loadMore(6)}>
          Older versions
        </button>
      )}
      {task.notice}
    </details>
  );
}
function Proof({
  scene,
  url,
  watermark = false,
}: {
  scene: Scene;
  url?: string;
  watermark?: boolean;
}) {
  if (url)
    return (
      <div className={watermark ? "proof marked" : "proof"}>
        <Preview scene={scene} url={url} />
      </div>
    );
  return (
    <div className="paper-page">
      <small>Page {scene.pageNumber} · Text layout</small>
      {scene.vignettes.map((v) => (
        <div key={v.vignetteId}>
          <p>{v.bubbleText || "…"}</p>
          <em>{v.imageryPrompt}</em>
        </div>
      ))}
    </div>
  );
}

export function Spreads(story: Story) {
  const { book, pages, latest } = story;
  const ready = book.status === "ready",
    preview = book.status === "preview_ready",
    drafts = book.status === "reviewing_drafts",
    board = book.status === "awaiting_storyboard_approval";
  const [mode, show] = useState<"edit" | "read" | "arrange" | "export">("edit");
  const [at, pick] = useState(0);
  const [edits, setEdits] = useState<{
    revision: number;
    items: Scene[];
  } | null>(null);
  const [instruction, describe] = useState("");
  const [saved, mark] = useState(false);
  const sheet = story.characters[0]?.sheetImageKey,
    art = book.coverKey ?? sheet;
  const urls = useAssets(book._id, [
    art,
    ...pages.map((p) => p.version?.imageKey),
    latest?.pdfKey,
  ]);
  const approve = useMutation(api.books.approve),
    save = useMutation(api.books.savePages),
    run = useMutation(api.books.run);
  const task = useTask(),
    bookId = book._id;
  const items = edits?.items ?? scenes(story);
  const scene = items[at],
    page = pages.find((p) => p._id === scene?.id);
  const canRedraw = !book.edition || !!book.redraws;
  const locked = task.busy || !!story.pendingPlan;
  const stale = !!edits && edits.revision !== book.revision;
  const link =
    latest?.pdfKey && latest.revision === book.revision
      ? urls[latest.pdfKey]
      : undefined;
  const hasFinal = pages.every((p) => p.version?.tier === "final");
  useUnsavedChanges(!!edits);
  if (!scene || !page) return null;
  async function saveAll() {
    if (!edits) return;
    await save({ bookId, revision: edits.revision, pages: edits.items });
    setEdits(null);
    mark(true);
  }
  const tabs = [
    ["edit", "Edit pages", FilePenLine],
    ["read", "Preview", BookOpen],
    ["arrange", "Reorder", Layers],
    ["export", "PDFs", Download],
  ] as const;
  function navigate(i: number) {
    pick(i);
    describe("");
    mark(false);
  }
  function render(draft: boolean) {
    task.run(async () => {
      await saveAll();
      await approve({
        bookId,
        stage: board ? "storyboard" : "finals",
        drafts: draft,
      });
    });
  }
  function redraw(kind: "cover" | "regenerate" | "edit") {
    if (!page) return;
    const message =
      kind === "cover"
        ? "Replace the cover?"
        : "Redraw page " + page?.pageNumber + "?";
    if (
      !confirm(
        message +
          (book.edition
            ? " This uses one redraw. You have " + book.redraws + " left."
            : ""),
      )
    )
      return;
    task.run(async () => {
      await saveAll();
      await run({
        bookId,
        action:
          kind === "cover"
            ? { kind }
            : kind === "edit"
              ? { kind, pageId: page._id, instruction }
              : { kind, pageId: page._id, tier: "final" },
      });
    });
  }
  if (mode === "arrange")
    return (
      <div className="order-view">
        <div className="row">
          <h2>Arrange your story</h2>
        </div>
        <p>
          Drag a handle or use the arrows. Each picture moves with its text.
        </p>
        <Board
          urls={urls}
          story={story}
          close={() => {
            show("edit");
            navigate(0);
          }}
        />
      </div>
    );
  return (
    <>
      <div className="tools">
        <div className="segmented">
          {tabs.map(([id, text, Icon]) =>
            id === "export" && !ready ? null : (
              <button
                type="button"
                key={id}
                disabled={
                  id === "arrange" && (locked || !!edits || items.length === 1)
                }
                aria-pressed={mode === id}
                onClick={() => show(id)}
              >
                <Icon size={16} />
                {text}
              </button>
            ),
          )}
        </div>
        <div className="cluster">
          {edits && (
            <button
              type="button"
              className="primary"
              disabled={locked || stale}
              onClick={() => task.run(saveAll)}
            >
              Save changes
            </button>
          )}
          {saved && !edits && <small role="status">Saved ✓</small>}
          <Billing story={story} disabled={!!edits || task.busy} />
          {board && book.edition !== "storybook" && (
            <button
              type="button"
              disabled={locked}
              onClick={() => render(true)}
            >
              Review illustrated drafts first
            </button>
          )}
          {(board || drafts) && (
            <button
              type="button"
              className="primary"
              disabled={locked || stale}
              onClick={() => render(false)}
            >
              Approve &amp; create final art
            </button>
          )}
          {ready && link && !edits && (
            <a className="button primary" href={link} download>
              <Download size={17} /> Download {latest?.format} PDF
            </a>
          )}
        </div>
      </div>
      {edits && (
        <div className="row unsaved">
          <p>
            {stale
              ? "This book changed elsewhere. Reload before editing again."
              : "Unsaved changes · Preview shows your edits. Save before exporting, reordering or buying."}
          </p>
          <button type="button" onClick={() => setEdits(null)}>
            Discard changes
          </button>
        </div>
      )}
      {task.notice}
      {preview && (
        <p className="studio-note">
          Your free preview includes the cast and up to two draft illustrations.
          Edit any page before you buy. Scene changes appear in the final
          artwork.
        </p>
      )}
      {mode === "read" ? (
        <section className="stage">
          <Reader
            spread
            pages={[
              <div className="leaf cover" key="cover">
                {!book.coverKey && <h2>{book.title}</h2>}
                <Art
                  url={art && urls[art]}
                  alt={book.coverKey ? "Cover" : "Character sheet"}
                />
                {!book.coverKey && (
                  <small>Character sheet · The final cover comes later</small>
                )}
              </div>,
              ...items.map((s, i) => {
                const key = pages[i]?.version?.imageKey;
                return (
                  <div key={s.id} className="leaf">
                    <Proof
                      scene={s}
                      url={key ? urls[key] : undefined}
                      watermark={preview}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigate(i);
                        show("edit");
                      }}
                    >
                      Edit page {i + 1}
                    </button>
                  </div>
                );
              }),
            ]}
          />
        </section>
      ) : mode === "export" ? (
        <div className="desk export-desk">
          <div className="stage">
            <div className="proof">
              <Art url={art && urls[art]} alt="Your book cover" />
            </div>
          </div>
          <aside className="card stack">
            <h2>Take your book home</h2>
            <p>
              Download again at any time. Export after each edit to include your
              latest changes.
            </p>
            {(!hasFinal || edits) && (
              <p className="error">
                {edits
                  ? "Save your edits first."
                  : "Choose a final illustration on every page before exporting."}
              </p>
            )}
            {(["digital", "print"] as const).map((format) => (
              <div key={format} className="export-option">
                <h3>{format === "digital" ? "Digital PDF" : "Print PDF"}</h3>
                <p>
                  {format === "digital"
                    ? "For reading on screen and sharing."
                    : "With extra space for trimming at the printer."}
                </p>
                {link && latest?.format === format && !edits ? (
                  <a className="button primary" href={link} download>
                    <Download size={16} />
                    Download {format} PDF
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={locked || !hasFinal || !!edits}
                    onClick={() =>
                      task.run(() =>
                        run({ bookId, action: { kind: "export", format } }),
                      )
                    }
                  >
                    Export {format} PDF
                  </button>
                )}
              </div>
            ))}
          </aside>
        </div>
      ) : (
        <section className="desk">
          <div className="canvas">
            <div className="stage">
              <div className="page-nav">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!at}
                  aria-label="Previous page"
                  onClick={() => navigate(at - 1)}
                >
                  <ChevronLeft />
                </button>
                <strong>
                  Page {at + 1} of {pages.length}
                </strong>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={at === pages.length - 1}
                  aria-label="Next page"
                  onClick={() => navigate(at + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <Proof
                scene={scene}
                url={page.version ? urls[page.version.imageKey] : undefined}
                watermark={preview}
              />
              <p className="hint">
                {page.version
                  ? "Edit the text to see it on the page."
                  : "Plan the words and the illustration side by side."}
              </p>
            </div>
            <div className="filmstrip">
              {items.map((s, i) => {
                const key = pages[i]?.version?.imageKey;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={"Edit page " + (i + 1)}
                    aria-pressed={at === i}
                    onClick={() => navigate(i)}
                  >
                    {key && urls[key] ? (
                      <Art url={urls[key]} alt="" />
                    ) : (
                      <FilePenLine size={18} />
                    )}
                    <span>{i + 1}</span>
                  </button>
                );
              })}
            </div>
            {art && (
              <details className="card cover-panel">
                <summary>
                  {book.coverKey
                    ? "Cover & art direction"
                    : "Character reference sheet"}
                </summary>
                <Art
                  url={urls[art]}
                  alt={book.coverKey ? "Cover" : "Character reference sheet"}
                />
                {book.coverIssues?.map((issue) => (
                  <p className="error" key={issue}>
                    {issue}
                  </p>
                ))}
                {ready && (
                  <button
                    type="button"
                    disabled={locked || !canRedraw}
                    onClick={() => redraw("cover")}
                  >
                    Redraw cover · 1 redraw
                  </button>
                )}
              </details>
            )}
          </div>
          <aside className="card stack page-inspector">
            <div>
              <span className="kicker">Page {at + 1}</span>
              <h3>Edit this page</h3>
            </div>
            {page.version?.qaIssues.map((issue) => (
              <p className="error" key={issue}>
                {issue}
              </p>
            ))}
            <fieldset disabled={locked} className="page-fields">
              <Fields
                scene={scene}
                characters={story.characters}
                layout={(board || preview) && !page.activeVersionId}
                onChange={(next) => {
                  mark(false);
                  setEdits({
                    revision: edits?.revision ?? book.revision,
                    items: items.map((x) => (x.id === next.id ? next : x)),
                  });
                }}
              />
            </fieldset>
            <small>
              Text changes are free.{" "}
              {ready
                ? "Change the scene and redraw to update the illustration."
                : "Scene notes guide the final illustration."}
            </small>
            <button
              type="button"
              className="primary"
              disabled={!edits || locked || stale}
              onClick={() => task.run(saveAll)}
            >
              {edits ? "Save changes" : "All changes saved"}
            </button>
            {ready && (
              <>
                <details className="art-controls">
                  <summary>
                    <Palette size={17} /> Change illustration
                  </summary>
                  <div className="stack">
                    <p>
                      Each new picture uses one redraw. You can restore a
                      previous version for free.
                    </p>
                    <label>
                      What should change?
                      <input
                        value={instruction}
                        onChange={(e) => describe(e.target.value)}
                        placeholder="Give Pip a blue scarf"
                        maxLength={1000}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={locked || !canRedraw || !instruction.trim()}
                      onClick={() => redraw("edit")}
                    >
                      Apply change · 1 redraw
                    </button>
                    <button
                      type="button"
                      disabled={locked || !canRedraw}
                      onClick={() => redraw("regenerate")}
                    >
                      Redraw from scene · 1 redraw
                    </button>
                  </div>
                </details>
                {!edits && (
                  <Versions key={page._id} page={page} story={story} />
                )}
              </>
            )}
          </aside>
        </section>
      )}
    </>
  );
}
