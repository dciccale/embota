"use client";
import { api } from "@embota/backend/api";
import { canPrint, canUseDrafts, isPaid } from "@embota/backend/catalog";
import { ratios } from "@embota/press";
import { BookReader } from "@embota/ui/components/book-reader";
import { geometry, type Page } from "@embota/world-stories";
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
import { useLanguage } from "@/components/language";
import { Billing, redrawSummary } from "./billing";
import { Board, Fields, type Scene, scenes } from "./board";
import { useConfirmation } from "./confirmation";
import {
  Art,
  type Asset,
  type Story,
  useAssets,
  useTask,
  useUnsavedChanges,
} from "./studio";
import { TranslateButton, TranslateCard } from "./translate-book";
import { Wireframe } from "./wireframe";

function Preview({
  scene,
  image,
  lowCaptions,
  priority,
}: {
  scene: Page;
  image?: Asset;
  lowCaptions?: number[];
  priority?: boolean;
}) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">(
    "loading",
  );
  return (
    <span className="art" aria-busy={status === "loading"}>
      {image && (
        <Art
          image={image}
          alt={t("Page ") + scene.pageNumber}
          loading="eager"
          fetchPriority={priority ? "high" : undefined}
          onResult={setStatus}
        />
      )}
      {status === "loaded" ? (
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
                alignItems: lowCaptions?.includes(i) ? "flex-end" : undefined,
                justifyContent:
                  v.bubblePosition === "left"
                    ? "flex-start"
                    : v.bubblePosition === "right"
                      ? "flex-end"
                      : "center",
              }}
            >
              <span
                className={v.speaker ? "speech" : "caption"}
                data-low={lowCaptions?.includes(i)}
              >
                {v.bubbleText}
              </span>
            </span>
          ) : null;
        })
      ) : (
        <span className="art-status" role="status">
          <BookOpen size={32} aria-hidden="true" />
          {status === "failed"
            ? t("Illustration unavailable.")
            : t("Loading illustration…")}
        </span>
      )}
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
  const { t } = useLanguage();
  const [opened, open] = useState(false);
  const { results, status, loadMore } = usePaginatedQuery(
    api.books.history,
    opened ? { pageId: page._id } : "skip",
    { initialNumItems: 6 },
  );
  const asset = useAssets(
    story.book._id,
    results.map((v) => v.imageKey),
  );
  const task = useTask(),
    select = useMutation(api.books.selectVersion);
  return (
    <details className="versions" onToggle={() => open(true)}>
      <summary>
        <History size={16} /> {t("Version history")}
      </summary>
      <p>{t("Restore an earlier illustration for free.")}</p>
      {results.map((v) => (
        <button
          type="button"
          key={v._id}
          disabled={task.busy || v._id === page.activeVersionId}
          onClick={() =>
            task.run(() => select({ bookId: story.book._id, versionId: v._id }))
          }
        >
          <Art
            image={asset(v.imageKey, "small")}
            alt={t("Version ") + v.versionNumber}
          />
          v{v.versionNumber} · {t(v.tier)}{" "}
          {v._id === page.activeVersionId ? t("· Current") : t("· Restore")}
        </button>
      ))}
      {status === "CanLoadMore" && (
        <button type="button" onClick={() => loadMore(6)}>
          {t("Older versions")}
        </button>
      )}
      {task.notice}
    </details>
  );
}

export type Illustration = NonNullable<Story["pages"][number]["version"]>;

export function Proof({
  scene,
  image,
  version,
  marked,
}: {
  scene: Page;
  image?: Asset;
  version: Illustration;
  marked?: boolean;
}) {
  const { t } = useLanguage();
  // The saved dimensions are available before the signed image URL.
  const ratio = version.width / version.height;
  return (
    <div
      className={marked ? "proof marked" : "proof"}
      data-preview={marked ? t("Preview") : undefined}
      style={{ aspectRatio: ratio, width: `min(100%, ${56 * ratio}vh)` }}
    >
      <Preview
        key={version.imageKey}
        scene={scene}
        image={image}
        lowCaptions={version.lowCaptions}
        priority
      />
    </div>
  );
}

export function Reader({
  story,
  items,
  asset,
  edit,
}: {
  story: Story;
  items: Scene[];
  asset: ReturnType<typeof useAssets>;
  edit?: (pageNumber: number) => void;
}) {
  const { t, readerLabels } = useLanguage();
  const { book, pages } = story;
  const sheet = story.characters[0]?.sheetImageKey;
  const [x = 1, y = 1] = ratios[book.aspectRatio].split(":").map(Number);
  return (
    <section className="stage">
      <BookReader
        title={book.title}
        labels={readerLabels}
        ratio={x / y}
        hasCover
        pages={[
          {
            id: "cover",
            content: book.coverKey ? (
              <Art
                image={asset(book.coverKey)}
                alt={t("Cover")}
                loading="eager"
              />
            ) : (
              <div className="cover-draft">
                <h2>{book.title}</h2>
                <Art
                  image={asset(sheet)}
                  alt={t("Character sheet")}
                  loading="eager"
                />
                <small>
                  {t("Character sheet · The final cover comes later")}
                </small>
              </div>
            ),
          },
          ...items.map((s, i) => {
            const version = pages[i]?.version;
            return {
              id: s.id,
              content: version ? (
                <Preview
                  key={version.imageKey}
                  scene={s}
                  image={asset(version.imageKey)}
                  lowCaptions={version.lowCaptions}
                />
              ) : (
                <Wireframe
                  page={s}
                  cast={story.characters}
                  ratio={book.aspectRatio}
                />
              ),
            };
          }),
        ]}
        renderTools={
          edit &&
          ((numbers) =>
            numbers.map((number) => (
              <button type="button" key={number} onClick={() => edit(number)}>
                <FilePenLine size={15} /> {t("Edit page")} {number}
              </button>
            )))
        }
      />
    </section>
  );
}

export function Spreads(story: Story) {
  const { t, label, lang } = useLanguage();
  const ask = useConfirmation();
  const { book, pages, latest } = story;
  const ready = book.status === "ready",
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
  const asset = useAssets(book._id, [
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
  const canRedraw = !book.edition || !!book.redraws || story.packBalance > 0;
  const locked = task.busy || !!story.pendingPlan;
  const stale = !!edits && edits.revision !== book.revision;
  const empty = items.find((item) =>
    item.vignettes.some((v) => !v.imageryPrompt.trim()),
  );
  const blocked = locked || stale || !!empty;
  const pdfKey = latest?.revision === book.revision ? latest.pdfKey : undefined;
  const link = asset(pdfKey)?.url;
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
    ["edit", t("Edit pages"), FilePenLine],
    ["read", t("Preview"), BookOpen],
    ["arrange", t("Reorder"), Layers],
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
  async function redraw(kind: "cover" | "regenerate" | "edit") {
    if (!page) return;
    const message =
      kind === "cover"
        ? t("Replace the cover?")
        : t("Redraw page ") + page?.pageNumber + "?";
    if (
      !(await ask({
        title: message,
        description: book.edition
          ? redrawSummary(story, lang)
          : t("This starts a new illustration and can incur generation costs."),
        accept: kind === "cover" ? t("Replace cover") : t("Redraw page"),
      }))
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
          <h2>{t("Arrange your story")}</h2>
        </div>
        <p>
          {t(
            "Drag a handle or use the arrows. Each picture moves with its text.",
          )}
        </p>
        <Board
          asset={asset}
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
              disabled={blocked}
              onClick={() => task.run(saveAll)}
            >
              {t("Save changes")}
            </button>
          )}
          {saved && !edits && <small role="status">{t("Saved ✓")}</small>}
          <Billing story={story} disabled={!!edits || task.busy} />
          {ready && isPaid(book.edition) && !story.pendingPlan && (
            <TranslateButton
              story={story}
              disabled={!!edits || task.busy || !hasFinal}
            />
          )}
          {board && canUseDrafts(book.edition) && (
            <button
              type="button"
              disabled={blocked}
              onClick={() => render(true)}
            >
              {t("Review illustrated drafts first")}
            </button>
          )}
          {(board || drafts) && (
            <button
              type="button"
              className="primary"
              disabled={blocked}
              onClick={() => render(false)}
            >
              {t("Approve & create final art")}
            </button>
          )}
          {ready && pdfKey && !edits && (
            <a
              className="button primary"
              href={link}
              download
              aria-disabled={!link}
            >
              <Download size={17} />{" "}
              {t(
                latest?.format === "digital"
                  ? "Download digital PDF"
                  : "Download print-shop PDF",
              )}
            </a>
          )}
        </div>
      </div>
      {edits && (
        <div className="row unsaved">
          <p>
            {stale
              ? t("This book changed elsewhere. Reload before editing again.")
              : empty
                ? lang === "es"
                  ? `Añade notas de ilustración a todas las viñetas de la página ${empty.pageNumber}.`
                  : `Add illustration notes to every panel on page ${empty.pageNumber}.`
                : t(
                    "Unsaved changes · Preview shows your edits. Save before exporting, reordering or buying.",
                  )}
          </p>
          <button type="button" onClick={() => setEdits(null)}>
            {t("Discard changes")}
          </button>
        </div>
      )}
      {ready && book.errorMessage && !task.busy && (
        <p className="error" role="alert">
          {label(book.errorMessage)}
        </p>
      )}
      {task.notice}
      {mode === "read" ? (
        <Reader
          story={story}
          items={items}
          asset={asset}
          edit={(number) => {
            navigate(number - 1);
            show("edit");
          }}
        />
      ) : mode === "export" ? (
        <div className="desk export-desk">
          <div className="stage">
            <div className="proof">
              <Art image={asset(art)} alt={t("Your book cover")} />
            </div>
          </div>
          <aside className="card stack">
            <h2>{t("Take your book home")}</h2>
            <p>
              {t(
                "Download again at any time. Export after each edit to include your latest changes.",
              )}
            </p>
            {(!hasFinal || edits) && (
              <p className="error">
                {edits
                  ? t("Save your edits first.")
                  : t(
                      "Choose a final illustration on every page before exporting.",
                    )}
              </p>
            )}
            {(["digital", "print"] as const)
              .filter(
                (format) => format === "digital" || canPrint(book.edition),
              )
              .map((format) => (
                <div key={format} className="export-option">
                  <h3>
                    {format === "digital"
                      ? t("Digital PDF")
                      : t("Print-shop PDF")}
                  </h3>
                  <p>
                    {format === "digital"
                      ? t("For reading on screen and printing at home.")
                      : t("With extra space for trimming at the printer.")}
                  </p>
                  {link && latest?.format === format && !edits ? (
                    <a className="button primary" href={link} download>
                      <Download size={16} />
                      {t(
                        format === "digital"
                          ? "Download digital PDF"
                          : "Download print-shop PDF",
                      )}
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
                      {t(
                        format === "digital"
                          ? "Export digital PDF"
                          : "Export print-shop PDF",
                      )}
                    </button>
                  )}
                </div>
              ))}
            <TranslateCard
              story={story}
              disabled={task.busy || !hasFinal || !!edits}
            />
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
                  aria-label={t("Previous page")}
                  onClick={() => navigate(at - 1)}
                >
                  <ChevronLeft />
                </button>
                <strong>
                  {t("Page")} {at + 1} {t("of")} {pages.length}
                </strong>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={at === pages.length - 1}
                  aria-label={t("Next page")}
                  onClick={() => navigate(at + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
              {page.version ? (
                <Proof
                  scene={scene}
                  image={asset(page.version.imageKey)}
                  version={page.version}
                />
              ) : (
                <Wireframe
                  page={scene}
                  cast={story.characters}
                  ratio={book.aspectRatio}
                />
              )}
              <p className="hint">
                {page.version
                  ? t("Edit the text to see it on the page.")
                  : t("Plan the words and the illustration side by side.")}
              </p>
            </div>
            <div className="filmstrip">
              {items.map((s, i) => {
                const image = asset(pages[i]?.version?.imageKey, "small");
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={t("Edit page ") + (i + 1)}
                    aria-pressed={at === i}
                    onClick={() => navigate(i)}
                  >
                    {image ? (
                      <Art image={image} alt="" />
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
                    ? t("Cover & art direction")
                    : t("Character reference sheet")}
                </summary>
                <Art
                  image={asset(art)}
                  alt={
                    book.coverKey ? t("Cover") : t("Character reference sheet")
                  }
                />
                {book.coverIssues?.map((issue) => (
                  <p className="error" key={issue}>
                    {issue}
                  </p>
                ))}
                {ready && book.coverKey && !book.coverIssues && (
                  <p>
                    {t(
                      "We couldn’t check this illustration automatically. Look it over before you export.",
                    )}
                  </p>
                )}
                {ready && (
                  <button
                    type="button"
                    disabled={blocked || !canRedraw}
                    onClick={() => redraw("cover")}
                  >
                    {t("Redraw cover · 1 redraw")}
                  </button>
                )}
              </details>
            )}
          </div>
          <aside className="card stack page-inspector">
            <div>
              <span className="kicker">
                {t("Page")} {at + 1}
              </span>
              <h3>{t("Edit this page")}</h3>
            </div>
            {page.version?.qaIssues.map((issue) => (
              <p className="error" key={issue}>
                {issue}
              </p>
            ))}
            {page.version?.qaSkipped && (
              <p>
                {t(
                  "We couldn’t check this illustration automatically. Look it over before you export.",
                )}
              </p>
            )}
            <fieldset disabled={locked} className="page-fields">
              <Fields
                scene={scene}
                characters={story.characters}
                layout={board && !page.activeVersionId}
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
              {t("Text changes are free.")}{" "}
              {ready
                ? t("Change the scene and redraw to update the illustration.")
                : t("Scene notes guide the final illustration.")}
            </small>
            <button
              type="button"
              className="primary"
              disabled={!edits || blocked}
              onClick={() => task.run(saveAll)}
            >
              {edits ? t("Save changes") : t("All changes saved")}
            </button>
            {ready && (
              <>
                <details className="art-controls">
                  <summary>
                    <Palette size={17} /> {t("Change illustration")}
                  </summary>
                  <div className="stack">
                    <p>
                      {t(
                        "Each new picture uses one redraw. You can restore a previous version for free.",
                      )}
                    </p>
                    <label>
                      {t("What should change?")}
                      <input
                        value={instruction}
                        onChange={(e) => describe(e.target.value)}
                        placeholder={t("Give Pip a blue scarf")}
                        maxLength={1000}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={blocked || !canRedraw || !instruction.trim()}
                      onClick={() => redraw("edit")}
                    >
                      {t("Apply change · 1 redraw")}
                    </button>
                    <button
                      type="button"
                      disabled={blocked || !canRedraw}
                      onClick={() => redraw("regenerate")}
                    >
                      {t("Redraw from scene · 1 redraw")}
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
