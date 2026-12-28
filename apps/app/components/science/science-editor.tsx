import { api } from "@embota/backend/api";
import {
  type Anchor,
  addressOf,
  type Check,
  type Edit,
} from "@embota/world-science";
import { useMutation } from "convex/react";
import {
  BookOpen,
  Check as CheckIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FilePenLine,
  FlaskConical,
  History,
  Palette,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { PackShop } from "../billing";
import { useConfirmation } from "../confirmation";
import { useLanguage } from "../language";
import { Art, useAssets, useTask, useUnsavedChanges } from "../studio";
import { LastPage, NamePoint, type Source, SpreadPage } from "./science-page";
import {
  allSources,
  type Edition,
  type Science,
  ScienceReader,
} from "./science-reader";

type Edits = {
  revision: number;
  text: Edit;
  // Only the pages with changed names.
  names: Record<number, Anchor[]>;
};
type Spread = Edit["spreads"][number];
const replaced = <T,>(list: T[], at: number, value: T) =>
  list.map((old, i) => (i === at ? value : old));
const filled = (lines: string[]) => lines.filter((line) => line.trim());
// An empty line is useful while a person writes, but not in the book.
const clean = (text: Edit): Edit => ({
  ...text,
  tryIt: {
    ...text.tryIt,
    need: filled(text.tryIt.need),
    steps: filled(text.tryIt.steps),
  },
});

function Sources({ sources }: { sources: Source[] }) {
  const { t } = useLanguage();
  if (!sources.length) return null;
  return (
    <details className="art-controls">
      <summary>
        <ExternalLink size={16} /> {t("Where these facts come from")}
      </summary>
      <ul className="sources">
        {sources.map(({ url, title }) => (
          <li key={url}>
            <a href={url} target="_blank" rel="noreferrer">
              {/* Some pages have no title, only their address. */}
              {title === url ? addressOf(url) : title}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Checks({
  checks,
  dismiss,
}: {
  checks: Check[];
  dismiss: (check: Check) => void;
}) {
  const { t } = useLanguage();
  return checks.map((check) => (
    <div className="page-check" key={check.text}>
      <strong>{t("Our reviewers were not sure")}</strong>
      <p>{check.text}</p>
      <button type="button" onClick={() => dismiss(check)}>
        <CheckIcon size={16} /> {t("I checked it")}
      </button>
    </div>
  ));
}

function Picture({
  story,
  edition,
  page,
  busy,
  paint,
  restore,
}: {
  story: Science;
  edition: Edition;
  page: number;
  busy: boolean;
  paint: (note?: string) => void;
  restore: (id: Edition["cover"]["versions"][number]["_id"]) => void;
}) {
  const { t, lang } = useLanguage();
  const [note, describe] = useState("");
  const { redraws, packs, cover, spreads } = edition;
  const total = redraws + packs;
  const versions = (page ? spreads[page - 1] : cover)?.versions ?? [];
  const asset = useAssets(
    story.book._id,
    versions.map((v) => v.key),
  );
  return (
    <>
      <details className="art-controls">
        <summary>
          <Palette size={17} /> {t("Change the picture")}
        </summary>
        <div className="stack">
          <p>
            {redraws > 0 && packs > 0
              ? lang === "es"
                ? `Te ${redraws === 1 ? "queda 1 dibujo nuevo" : `quedan ${redraws} dibujos nuevos`} en este libro y ${packs} en tus packs. Primero se usan los del libro. Puedes volver al anterior cuando quieras.`
                : `You have ${redraws} new ${redraws === 1 ? "picture" : "pictures"} left in this book and ${packs} in your packs. We use the book’s first. You can go back to the old one at any time.`
              : redraws > 0
                ? lang === "es"
                  ? `Te ${redraws === 1 ? "queda 1 dibujo nuevo" : `quedan ${redraws} dibujos nuevos`} en este libro. Puedes volver al anterior cuando quieras.`
                  : `You have ${redraws} new ${redraws === 1 ? "picture" : "pictures"} left in this book. You can go back to the old one at any time.`
                : packs > 0
                  ? lang === "es"
                    ? `A este libro no le quedan dibujos nuevos, pero tienes ${packs} en tus packs. Puedes volver al anterior cuando quieras.`
                    : `This book has no new pictures left, and you have ${packs} in your packs. You can go back to the old one at any time.`
                  : t("This book has no new pictures left.")}
          </p>
          <label>
            {t("What should change?")}
            <textarea
              rows={3}
              maxLength={500}
              value={note}
              onChange={(event) => describe(event.target.value)}
              placeholder={t("Make the heart larger and remove the clouds")}
            />
          </label>
          <button
            type="button"
            disabled={busy || !total || !note.trim()}
            onClick={() => paint(note)}
          >
            {t("Paint it with this change")}
          </button>
          <button
            type="button"
            disabled={busy || !total}
            onClick={() => paint()}
          >
            {t("Paint it again from the start")}
          </button>
          <PackShop disabled={busy} />
        </div>
      </details>
      {versions.length > 1 && (
        <details className="versions">
          <summary>
            <History size={16} /> {t("Earlier pictures")}
          </summary>
          {versions.map(({ _id, key, current }, i) => (
            <button
              type="button"
              key={_id}
              disabled={busy || current}
              onClick={() => restore(_id)}
            >
              <Art image={asset(key, "small")} alt="" />
              {t("Picture")} {versions.length - i}{" "}
              {current ? t("· Current") : t("· Use this one")}
            </button>
          ))}
        </details>
      )}
    </>
  );
}

function Names({
  labels,
  at,
  select,
  change,
}: {
  labels: Anchor[];
  at: number | null;
  select: (at: number | null) => void;
  change: (labels: Anchor[]) => void;
}) {
  const { t } = useLanguage();
  return (
    <fieldset className="page-names">
      <legend>{t("Names on the picture")}</legend>
      {labels.map((label, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: The place is the identity of a name.
        <div key={i} aria-current={i === at || undefined}>
          <input
            aria-label={`${t("Name")} ${i + 1}`}
            value={label.word}
            maxLength={52}
            onFocus={() => select(i)}
            onChange={(event) =>
              change(
                replaced(labels, i, { ...label, word: event.target.value }),
              )
            }
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={`${t("Remove the name")} ${label.word}`}
            onClick={() => {
              select(null);
              change(labels.filter((_, other) => other !== i));
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={labels.length >= 12}
        onClick={() => {
          select(labels.length);
          change([...labels, { word: "", x: 0.5, y: 0.5 }]);
        }}
      >
        <Plus size={16} /> {t("Add a name")}
      </button>
      {labels.length > 0 && (
        <small>
          {t(
            "Move a point on the picture with the mouse, your finger or the arrow keys.",
          )}
        </small>
      )}
    </fieldset>
  );
}

function SpreadFields({
  spread,
  change,
}: {
  spread: Spread;
  change: (spread: Spread) => void;
}) {
  const { t } = useLanguage();
  const field = (name: keyof Spread) => ({
    value: spread[name],
    onChange: (event: { target: { value: string } }) =>
      change({ ...spread, [name]: event.target.value }),
  });
  return (
    <>
      <label>
        {t("Heading")}
        <input {...field("heading")} maxLength={120} />
      </label>
      <label>
        {t("Text")}
        <textarea {...field("body")} rows={8} maxLength={1600} />
      </label>
      <label>
        {t("Extra line")}
        <textarea {...field("aside")} rows={2} maxLength={300} />
        <small>{t("Leave it empty if the page does not need it.")}</small>
      </label>
    </>
  );
}

function LastFields({
  text,
  change,
}: {
  text: Edit;
  change: (text: Partial<Edit>) => void;
}) {
  const { t } = useLanguage();
  const { tryIt, words } = text;
  const lines = (value: string) => value.split("\n");
  const update = (part: Partial<Edit["tryIt"]>) =>
    change({ tryIt: { ...tryIt, ...part } });
  return (
    <>
      <label>
        {t("Activity")}
        <input
          value={tryIt.title}
          maxLength={120}
          onChange={(event) => update({ title: event.target.value })}
        />
      </label>
      <label>
        {t("You need · one thing on each line")}
        <textarea
          rows={4}
          value={tryIt.need.join("\n")}
          onChange={(event) => update({ need: lines(event.target.value) })}
        />
      </label>
      <label>
        {t("Steps · one on each line, from 2 to 5")}
        <textarea
          rows={7}
          value={tryIt.steps.join("\n")}
          onChange={(event) => update({ steps: lines(event.target.value) })}
        />
      </label>
      <label>
        {t("What happened?")}
        <textarea
          rows={4}
          maxLength={520}
          value={tryIt.why}
          onChange={(event) => update({ why: event.target.value })}
        />
      </label>
      <fieldset className="page-words">
        <legend>{t("New words")}</legend>
        {words.map((entry, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: The place is the identity of a word.
          <div key={i}>
            <input
              aria-label={`${t("Word")} ${i + 1}`}
              value={entry.word}
              maxLength={60}
              onChange={(event) =>
                change({
                  words: replaced(words, i, {
                    ...entry,
                    word: event.target.value,
                  }),
                })
              }
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={`${t("Remove the word")} ${entry.word}`}
              disabled={words.length <= 2}
              onClick={() =>
                change({ words: words.filter((_, other) => other !== i) })
              }
            >
              <Trash2 size={16} />
            </button>
            <textarea
              aria-label={`${t("Meaning of")} ${entry.word}`}
              rows={2}
              value={entry.meaning}
              maxLength={320}
              onChange={(event) =>
                change({
                  words: replaced(words, i, {
                    ...entry,
                    meaning: event.target.value,
                  }),
                })
              }
            />
          </div>
        ))}
        <button
          type="button"
          disabled={words.length >= 8}
          onClick={() =>
            change({ words: [...words, { word: "", meaning: "" }] })
          }
        >
          <Plus size={16} /> {t("Add a word")}
        </button>
      </fieldset>
    </>
  );
}

export function ScienceEditor({
  story,
  edition,
  at,
  go,
}: {
  story: Science;
  edition: Edition;
  // 0 is the cover. The last page has the activity and the words.
  at: number;
  go: (page: number) => void;
}) {
  const { t, lang, label } = useLanguage();
  const ask = useConfirmation();
  const { book, checks, pdfKey, pdfIsOld } = story;
  const { cover, spreads, look } = edition;
  const { _id: bookId, age, language } = book;
  const save = useMutation(api.science.edits.save);
  const dismiss = useMutation(api.science.edits.dismiss);
  const repaint = useMutation(api.science.edits.repaint);
  const restore = useMutation(api.science.edits.restore);
  const makePdf = useMutation(api.science.edits.makePdf);
  const task = useTask();
  const [mode, show] = useState<"edit" | "read">("edit");
  const [edits, setEdits] = useState<Edits | null>(null);
  const [saved, mark] = useState(false);
  const [name, selectName] = useState<number | null>(null);
  const [tooLong, setTooLong] = useState<number[]>([]);
  const asset = useAssets(bookId, [
    cover.key,
    ...spreads.map((s) => s.key),
    pdfKey,
  ]);
  useUnsavedChanges(!!edits);
  const text = edits?.text ?? edition.text;
  const labels = spreads.map((s, i) => edits?.names[i + 1] ?? s.labels);
  const last = spreads.length + 1;
  const spread = text.spreads[at - 1];
  const picture = spreads[at - 1];
  const names = labels[at - 1] ?? [];
  const stale = !!edits && edits.revision !== edition.revision;
  const blocked = task.busy || stale || (!!edits && tooLong.length > 0);
  const link = asset(pdfKey)?.url;
  const pageName = (page: number) =>
    page === 0
      ? t("Cover")
      : page === last
        ? t("Last page")
        : `${t("Page")} ${page}`;
  function open(page: number) {
    go(page);
    selectName(null);
    show("edit");
  }
  function change(part: Partial<Omit<Edits, "revision">>) {
    mark(false);
    setEdits({
      revision: edits?.revision ?? edition.revision,
      text,
      names: edits?.names ?? {},
      ...part,
    });
  }
  const changeText = (part: Partial<Edit>) =>
    change({ text: { ...text, ...part } });
  const changeNames = (next: Anchor[]) =>
    change({ names: { ...edits?.names, [at]: next } });
  const measure = (page: number) => (fits: boolean) =>
    setTooLong((pages) =>
      fits === !pages.includes(page)
        ? pages
        : fits
          ? pages.filter((p) => p !== page)
          : [...pages, page],
    );
  async function saveAll() {
    if (!edits) return;
    await save({
      bookId,
      revision: edits.revision,
      text: clean(edits.text),
      names: Object.entries(edits.names).map(([page, labels]) => ({
        page: Number(page),
        labels,
      })),
    });
    setEdits(null);
    mark(true);
  }
  async function paint(note?: string) {
    const accepted = await ask({
      title:
        lang === "es" ? "¿Pintar un dibujo nuevo?" : "Paint a new picture?",
      description: t(
        "It takes a few minutes. The book keeps the old picture, so you can go back to it.",
      ),
      accept: t("Paint it"),
    });
    if (accepted)
      task.run(async () => {
        await saveAll();
        await repaint({ bookId, page: at, note });
      });
  }
  const tabs = [
    ["edit", t("Edit pages"), FilePenLine],
    ["read", t("Read"), BookOpen],
  ] as const;
  const toCheck = [...new Set(checks.map((check) => check.page))];
  return (
    <>
      <div className="tools">
        <div className="segmented">
          {tabs.map(([id, title, Icon]) => (
            <button
              type="button"
              key={id}
              aria-pressed={mode === id}
              onClick={() => show(id)}
            >
              <Icon size={16} />
              {title}
            </button>
          ))}
        </div>
        <div className="cluster">
          {saved && !edits && <small role="status">{t("Saved ✓")}</small>}
          {edits ? (
            <button
              type="button"
              className="primary"
              disabled={blocked}
              onClick={() => task.run(saveAll)}
            >
              {t("Save changes")}
            </button>
          ) : pdfKey && !pdfIsOld ? (
            <a
              className="button primary"
              href={link}
              download
              aria-disabled={!link}
            >
              <Download size={17} /> {t("Download digital PDF")}
            </a>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={task.busy}
              onClick={() => task.run(() => makePdf({ bookId }))}
            >
              <Download size={17} /> {t("Update the PDF")}
            </button>
          )}
        </div>
      </div>
      {edits && (
        <div className="row unsaved">
          <p>
            {stale
              ? t("This book changed elsewhere. Reload before editing again.")
              : tooLong.length
                ? `${t("Some text does not fit:")} ${tooLong.map(pageName).join(", ")}.`
                : t("You have changes that are not saved.")}
          </p>
          <button
            type="button"
            onClick={() => {
              setEdits(null);
              setTooLong([]);
              selectName(null);
            }}
          >
            {t("Discard changes")}
          </button>
        </div>
      )}
      {book.errorMessage && !task.busy && (
        <p className="error" role="alert">
          {label(book.errorMessage)}
        </p>
      )}
      {task.notice}
      {toCheck.length > 0 && (
        <div className="book-checks">
          <p>
            <strong>{t("Look at these before you read it together")}</strong>
          </p>
          <div className="cast-tabs">
            {toCheck.map((page) => (
              <button
                type="button"
                key={page}
                aria-pressed={mode === "edit" && page === at}
                onClick={() => open(page)}
              >
                {pageName(page)}
              </button>
            ))}
          </div>
        </div>
      )}
      {mode === "read" ? (
        <ScienceReader
          story={story}
          edition={edition}
          draft={{ text, labels }}
          asset={asset}
          edit={open}
        />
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
                  onClick={() => open(at - 1)}
                >
                  <ChevronLeft />
                </button>
                <strong>{pageName(at)}</strong>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={at === last}
                  aria-label={t("Next page")}
                  onClick={() => open(at + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <div className="science-proof">
                {spread && picture ? (
                  <SpreadPage
                    key={at}
                    look={look}
                    spread={spread}
                    number={at}
                    image={asset(picture.key)}
                    labels={names}
                    age={age}
                    language={language}
                    scaleNote={picture.scaleNote}
                    alt={pageName(at)}
                    onFit={measure(at)}
                  >
                    {names.map((anchor, i) => (
                      <NamePoint
                        // biome-ignore lint/suspicious/noArrayIndexKey: The place is the identity of a name.
                        key={i}
                        label={anchor}
                        text={`${t("Move the name")} ${anchor.word}`}
                        selected={i === name}
                        onSelect={() => selectName(i)}
                        onMove={(x, y) =>
                          changeNames(replaced(names, i, { ...anchor, x, y }))
                        }
                      />
                    ))}
                  </SpreadPage>
                ) : at === last ? (
                  <LastPage
                    look={look}
                    text={clean(text)}
                    sources={allSources(edition)}
                    language={language}
                    onFit={measure(at)}
                  />
                ) : (
                  <Art
                    image={asset(cover.key)}
                    alt={t("Cover")}
                    loading="eager"
                  />
                )}
              </div>
            </div>
            <div className="filmstrip">
              {Array.from({ length: last + 1 }, (_, page) => {
                const key = page ? spreads[page - 1]?.key : cover.key;
                return (
                  <button
                    // biome-ignore lint/suspicious/noArrayIndexKey: The number is the identity of a page.
                    key={page}
                    type="button"
                    aria-label={pageName(page)}
                    aria-pressed={at === page}
                    onClick={() => open(page)}
                  >
                    {key ? (
                      <Art image={asset(key, "small")} alt="" />
                    ) : (
                      <FlaskConical size={22} />
                    )}
                    <span data-check={toCheck.includes(page)}>
                      {page && page < last ? page : pageName(page)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <aside className="card stack page-inspector">
            <h3>{pageName(at)}</h3>
            <Checks
              checks={checks.filter((check) => check.page === at)}
              dismiss={(check) => task.run(() => dismiss({ bookId, ...check }))}
            />
            {/* The fields stay the same element of one page while its text changes. */}
            <fieldset
              key={at}
              disabled={task.busy || stale}
              className="page-fields"
            >
              {spread ? (
                <>
                  <SpreadFields
                    spread={spread}
                    change={(next) =>
                      changeText({
                        spreads: replaced(text.spreads, at - 1, next),
                      })
                    }
                  />
                  <Names
                    labels={names}
                    at={name}
                    select={selectName}
                    change={changeNames}
                  />
                </>
              ) : at === last ? (
                <LastFields text={text} change={changeText} />
              ) : (
                <label>
                  {t("Title")}
                  <input
                    value={text.title}
                    maxLength={90}
                    onChange={(event) =>
                      changeText({ title: event.target.value })
                    }
                  />
                  <small>
                    {t(
                      "The title is part of the cover picture. To change it there, save it and paint the cover again.",
                    )}
                  </small>
                </label>
              )}
            </fieldset>
            {edits && tooLong.includes(at) && (
              <p className="error" role="alert">
                {t("The text does not fit on this page. Make it shorter.")}
              </p>
            )}
            <button
              type="button"
              className="primary"
              disabled={!edits || blocked}
              onClick={() => task.run(saveAll)}
            >
              {edits ? t("Save changes") : t("All changes saved")}
            </button>
            {at === last ? (
              <Sources sources={edition.activitySources} />
            ) : (
              <>
                {picture && <Sources sources={picture.sources} />}
                <Picture
                  key={at}
                  story={story}
                  edition={edition}
                  page={at}
                  busy={blocked}
                  paint={paint}
                  restore={(pictureId) =>
                    task.run(async () => {
                      await saveAll();
                      await restore({ bookId, pictureId });
                    })
                  }
                />
              </>
            )}
          </aside>
        </section>
      )}
    </>
  );
}
