"use client";
import { api } from "@embota/backend/api";
import { minPages, offers, price } from "@embota/backend/catalog";
import { Reader } from "@embota/ui/components/reader";
import {
  type Brief,
  bookLanguages,
  compositionLabels,
  compositions,
  manuscriptTooLong,
  textLimit,
} from "@embota/world-stories";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  FilePenLine,
  Layers,
  Settings2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language";
import { Billing } from "./billing";
import { useConfirmation } from "./confirmation";
import { ManuscriptCaptions } from "./manuscript-captions";
import { type Story, useTask, useUnsavedChanges } from "./studio";
import { StylePicker } from "./style-picker";
import { TeamStrip } from "./team-desk";

type Plan = { caption: string; scene: string };
const blank = () => ({ caption: "", scene: "" });
function initial({ book: b }: Story) {
  return {
    title: b.draftTitle ?? "",
    userPrompt: b.userPrompt,
    keepNarration: b.keepNarration,
    language: b.language,
    ageGroup: b.ageGroup,
    artStylePreset: b.artStylePreset,
    composition: b.composition ?? "auto",
    aspectRatio: b.aspectRatio,
    pagePlan: b.pagePlan ?? Array.from({ length: b.targetPageCount }, blank),
  };
}
function MiniDraft({ story }: { story: Story }) {
  const { book, pendingPlan } = story;
  const { lang, t, label } = useLanguage();
  const { run, busy, notice } = useTask();
  const open = useAction(api.checkout.open);
  const options = useQuery(api.billing.options, {});
  function checkout(cancel: boolean) {
    run(async () => {
      const url = await open({
        bookId: book._id,
        plan: "mini",
        locale: lang,
        cancel,
      });
      if (url) window.location.assign(url);
    });
  }
  return (
    <section className="narrow heading stack">
      <span className="kicker">Mini · {price("mini", lang)}</span>
      <h1>{t("Your story")}</h1>
      <div className="card stack">
        <p style={{ whiteSpace: "pre-line" }}>{book.userPrompt}</p>
        <strong>
          {book.targetPageCount} {t("pages")} · {label(book.artStylePreset)} ·{" "}
          {book.language.toUpperCase()}
        </strong>
        <p>
          {lang === "es"
            ? "Crearemos el cuento automáticamente. Mini no tiene vista previa antes de pagar."
            : "We’ll create your book automatically. Mini has no preview before payment."}
        </p>
        {options?.checkout === "sandbox" && (
          <small>{t("Stripe sandbox · Test payments only.")}</small>
        )}
        {options?.checkout === "unavailable" ? (
          <p>{t("Checkout is temporarily unavailable.")}</p>
        ) : (
          <button
            className="primary"
            type="button"
            disabled={busy || !options}
            onClick={() => checkout(false)}
          >
            {t("Finish checkout")} · {price("mini", lang)}
          </button>
        )}
        {pendingPlan && (
          <button type="button" disabled={busy} onClick={() => checkout(true)}>
            {lang === "es" ? "Cancelar el pago" : "Cancel checkout"}
          </button>
        )}
        {notice}
      </div>
    </section>
  );
}
export function Draft({ story }: { story: Story }) {
  return story.book.miniDraft ? (
    <MiniDraft story={story} />
  ) : (
    <EditableDraft story={story} />
  );
}
function EditableDraft({ story }: { story: Story }) {
  const { t, lang, label, readerLabels } = useLanguage();
  const ask = useConfirmation();
  const { book } = story;
  const options = useQuery(api.billing.options, {});
  const save = useMutation(api.books.saveDraft);
  const [data, set] = useState(() => initial(story));
  const [saved, markSaved] = useState(data);
  const [failure, fail] = useState(false);
  const [saving, markSaving] = useState(false);
  const [tab, go] = useState<"write" | "plan" | "read">("write");
  const rev = useRef(book.revision);
  const [at, pick] = useState(0);
  const plan = data.pagePlan;
  // Drafts from before the page minimum can keep their length until checkout.
  const fewest = Math.min(plan.length, minPages);
  const dirty = data !== saved;
  const locked = !!story.pendingPlan;
  const stale = !saving && book.revision !== rev.current;
  const title = data.title.trim() || t("Untitled story");
  function change(patch: Partial<typeof data>) {
    fail(false);
    set((prev) => ({ ...prev, ...patch }));
  }
  function update(patch: Partial<Plan>) {
    change({
      pagePlan: plan.map((p, i) => (i === at ? { ...p, ...patch } : p)),
    });
  }
  function move(step: number) {
    const next = at + step,
      copy = plan.slice();
    const a = copy[at],
      b = copy[next];
    if (!a || !b) return;
    copy[at] = b;
    copy[next] = a;
    change({ pagePlan: copy });
    pick(next);
  }
  async function resize(n: number) {
    if (n < fewest || n > offers.pro.pages) return;
    if (
      n < plan.length &&
      plan.slice(n).some((p) => p.caption || p.scene) &&
      !(await ask({
        title: t("Remove pages from your draft?"),
        description:
          lang === "es"
            ? `Al reducir el libro a ${n} ${n === 1 ? "página" : "páginas"}, perderás los textos y las notas de ilustración de las páginas eliminadas.`
            : `Reducing the book to ${n} ${n === 1 ? t("page") : t("pages")} will discard the captions and illustration notes on the removed pages.`,
        accept: t("Remove pages"),
        cancel: t("Keep pages"),
        tone: "danger",
      }))
    )
      return;
    change({
      pagePlan: Array.from({ length: n }, (_, i) => plan[i] ?? blank()),
    });
    pick(Math.min(at, n - 1));
  }
  useEffect(() => {
    if (!dirty || locked || saving || failure || !data.userPrompt.trim())
      return;
    const timer = setTimeout(async () => {
      markSaving(true);
      try {
        rev.current = await save({
          ...data,
          revision: rev.current,
          bookId: book._id,
          targetPageCount: data.pagePlan.length,
        });
        markSaved(data);
      } catch {
        fail(true);
      } finally {
        markSaving(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [data, dirty, failure, locked, saving, book._id, save]);
  useUnsavedChanges(dirty);
  const hasNotes = plan.some((p) => p.caption.trim() || p.scene.trim());
  const tooLong = manuscriptTooLong({ ...data, targetPageCount: plan.length });
  const tooShort = !locked && plan.length < minPages;
  const limit = textLimit(plan.length, data.composition).toLocaleString(lang);
  const trial =
    options?.generationReady && !options.used && story.creator && !locked;
  const captions = data.keepNarration && (
    <ManuscriptCaptions
      text={data.userPrompt}
      plan={plan}
      apply={(pagePlan) => {
        change({ pagePlan });
        pick(0);
        go("plan");
      }}
    />
  );
  function promptFor(i: number) {
    if (plan.length === 1) return t("What moment brings this story to life?");
    if (!i) return t("Where does your story begin?");
    if (i === plan.length - 1) return t("How does the story end?");
    if (i === Math.floor(plan.length / 2)) return t("What changes everything?");
    return i < plan.length / 2
      ? t("What does your character want?")
      : t("What does your character do next?");
  }
  const tabs = [
    ["write", t("Story"), FilePenLine],
    ["plan", t("Page notes"), Layers],
    ["read", t("Text preview"), BookOpen],
  ] as const;
  return (
    <section className="workshop">
      <div className="work-title">
        <div>
          <span className="kicker">{t("Free draft")}</span>
          <h1>{title}</h1>
        </div>
        <div role="status" className="save-state">
          {locked ? (
            t("Checkout pending")
          ) : !data.userPrompt.trim() ? (
            t("Add a story to save")
          ) : failure ? (
            t("Unsaved")
          ) : dirty ? (
            t("Saving…")
          ) : (
            <>
              <Check size={16} />
              {t("Saved to library")}
            </>
          )}
        </div>
      </div>
      {options && (
        <section className="draft-next" aria-label={t("Next step")}>
          <Image
            unoptimized
            src="/app/studio/fox.webp"
            width={76}
            height={76}
            alt=""
          />
          <div>
            <h2>
              {locked
                ? t("Checkout in progress")
                : !options.generationReady
                  ? t("Your draft")
                  : plan.length === 1
                    ? t("Let the team plan your page")
                    : lang === "es"
                      ? `Deja que el equipo planifique las ${plan.length} páginas`
                      : `Let the team plan all ${plan.length} pages`}
            </h2>
            <p>
              {locked
                ? t("Resume checkout or cancel it to edit this draft again.")
                : !options.generationReady
                  ? t("You can also add your own captions in Page notes.")
                  : trial
                    ? t(
                        "Page notes are optional. Review and edit the story, characters and layouts before requesting sample illustrations.",
                      )
                    : options.used
                      ? t(
                          "You’ve used your free preview. Keep editing for free, or choose a paid plan to start this book.",
                        )
                      : t(
                          "You can keep editing for free. The book’s creator can request a preview if they have one available.",
                        )}
            </p>
            {tooShort && (
              <p className="error">
                {lang === "es"
                  ? `Tu cuento tiene ${plan.length} ${plan.length === 1 ? "página" : "páginas"}. Añade páginas hasta llegar a ${minPages} para continuar.`
                  : `Your story has ${plan.length} ${plan.length === 1 ? "page" : "pages"}. Add pages to reach ${minPages} before you continue.`}
              </p>
            )}
            {tooLong && (
              <p className="error">
                {lang === "es"
                  ? `Tu manuscrito es demasiado largo. Con estos ajustes caben ${limit} caracteres.`
                  : `Your manuscript is too long. These settings hold up to ${limit} characters.`}{" "}
                {t(
                  "Add pages, choose another composition or start with an idea so the storyteller can adapt it.",
                )}
              </p>
            )}
            {trial && options.verified && (
              <small>
                {t("You’ll confirm first. Your one free preview includes")}{" "}
                {plan.length === 1
                  ? t("one illustrated page")
                  : t("the first two illustrated pages")}
                {t(". No card needed.")}
              </small>
            )}
          </div>
          <Billing
            story={story}
            disabled={dirty || saving || stale || tooLong || tooShort}
          />
        </section>
      )}
      <div className="tools">
        <div className="segmented">
          {tabs.map(([id, text, Icon]) => (
            <button
              type="button"
              key={id}
              aria-pressed={tab === id}
              onClick={() => go(id)}
            >
              <Icon size={16} />
              {text}
            </button>
          ))}
        </div>
      </div>
      {failure && (
        <p className="error">
          {t(
            "Could not save your draft. Check your connection or reopen the book if someone else changed it.",
          )}{" "}
          <button type="button" onClick={() => fail(false)}>
            {t("Try again")}
          </button>
        </p>
      )}
      {stale && !failure && (
        <p className="error">
          {t(
            "This draft changed in another window. Reload to see the latest version before continuing.",
          )}
        </p>
      )}
      {tab === "read" ? (
        <section className="stage">
          {hasNotes ? (
            <>
              <p className="hint">
                {t(
                  "These are your page notes. The team will fill the gaps when it plans the book.",
                )}
              </p>
              <Reader
                labels={readerLabels}
                hasCover={false}
                pages={plan.map((p, i) => (
                  <div className="paper-page" key={"page-" + String(i + 1)}>
                    <small>
                      {t("Page")} {i + 1}
                    </small>
                    {p.caption.trim() ? (
                      <p>{p.caption}</p>
                    ) : (
                      <small>{t("The team will write this page.")}</small>
                    )}
                    {p.scene.trim() && (
                      <em>
                        {t("Illustration note ·")} {p.scene}
                      </em>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        pick(i);
                        go("plan");
                      }}
                    >
                      {locked ? t("View") : t("Edit")} {t("page")} {i + 1}
                    </button>
                  </div>
                ))}
              />
            </>
          ) : (
            <article className="sheet stack draft-source">
              <span className="kicker">
                {data.keepNarration
                  ? t("Your manuscript")
                  : t("Your story idea")}
              </span>
              <h2>{title}</h2>
              <p>
                {data.userPrompt.trim() ||
                  t("Add your story in the Story tab to read it here.")}
              </p>
              <small>
                {trial && options.verified
                  ? t(
                      "Choose “Plan my book for free” above to see a layout for every page. You’ll confirm first.",
                    )
                  : t(
                      "The team will create page layouts when planning starts.",
                    )}{" "}
                {t("You can also add your own captions in Page notes.")}
              </small>
              <div className="cluster">
                <button type="button" onClick={() => go("write")}>
                  {t("Back to story")}
                </button>
                <button type="button" onClick={() => go("plan")}>
                  {locked ? t("View") : t("Add")} {t("page notes")}
                </button>
              </div>
            </article>
          )}
        </section>
      ) : (
        <fieldset disabled={locked} className="desk">
          {tab === "write" ? (
            <>
              <div className="sheet stack">
                <label>
                  {t("Book title (optional)")}
                  <input
                    value={data.title}
                    maxLength={140}
                    onChange={(e) => change({ title: e.target.value })}
                    className="draft-title"
                    placeholder={t("Leave blank for the team to choose")}
                  />
                </label>
                <div className="segmented">
                  <button
                    type="button"
                    aria-pressed={!data.keepNarration}
                    onClick={() =>
                      data.keepNarration && change({ keepNarration: false })
                    }
                  >
                    {t("Start with an idea")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={data.keepNarration}
                    onClick={() =>
                      !data.keepNarration && change({ keepNarration: true })
                    }
                  >
                    {t("Use my manuscript")}
                  </button>
                </div>
                <p className="hint">
                  {data.keepNarration
                    ? t(
                        "Use this for a finished story. The team will keep your wording and divide it into panels. Switching modes keeps the text below.",
                      )
                    : t(
                        "The storyteller will expand your idea into narration and dialogue for your reader’s age. Already written the story? Choose “Use my manuscript” to keep your wording.",
                      )}
                </p>
                <label>
                  {data.keepNarration
                    ? t("Your manuscript")
                    : t("What happens in your story?")}
                  <textarea
                    className="writing"
                    value={data.userPrompt}
                    rows={8}
                    maxLength={24000}
                    onChange={(e) => change({ userPrompt: e.target.value })}
                  />
                </label>
                {!data.userPrompt.trim() && (
                  <span className="error">
                    {t("Add an idea or manuscript to save.")}
                  </span>
                )}
                {captions}
                <button
                  type="button"
                  className="next-action"
                  onClick={() => go("plan")}
                >
                  {hasNotes
                    ? t("Edit page notes")
                    : t("Add optional captions or illustration notes")}{" "}
                  →
                </button>
              </div>
              <aside className="card stack">
                <h3>
                  <Settings2 size={21} /> {t("Book settings")}
                </h3>
                <StylePicker
                  value={data.artStylePreset}
                  onChange={(artStylePreset) => change({ artStylePreset })}
                />
                <label>
                  {t("Composition")}
                  <select
                    value={data.composition}
                    onChange={(e) =>
                      change({
                        composition: e.target.value as Brief["composition"],
                      })
                    }
                  >
                    {compositions.map((v) => (
                      <option key={v} value={v}>
                        {label(compositionLabels[v])}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("Page shape")}
                  <select
                    value={data.aspectRatio}
                    onChange={(e) =>
                      change({
                        aspectRatio: e.target.value as Brief["aspectRatio"],
                      })
                    }
                  >
                    <option value="landscape">{t("Landscape")}</option>
                    <option value="square">{t("Square")}</option>
                    <option value="portrait">{t("Portrait")}</option>
                  </select>
                </label>
                <div className="fields">
                  <label>
                    {t("Pages")}
                    <select
                      value={plan.length}
                      onChange={(e) => resize(Number(e.target.value))}
                    >
                      {Array.from(
                        { length: offers.pro.pages - fewest + 1 },
                        (_, i) => (
                          <option key={String(fewest + i)}>{fewest + i}</option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    {t("Reader age")}
                    <select
                      value={data.ageGroup}
                      onChange={(e) =>
                        change({ ageGroup: Number(e.target.value) })
                      }
                    >
                      {Array.from({ length: 8 }, (_, i) => (
                        <option key={String(i + 1)}>{i + 1}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  {t("Book language")}
                  <select
                    value={data.language}
                    onChange={(e) => change({ language: e.target.value })}
                  >
                    {Object.entries(bookLanguages).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </aside>
            </>
          ) : (
            <>
              <section className="sheet stack">
                <div className="row">
                  <h2>
                    {t("Page")} {at + 1}
                  </h2>
                  <div className="cluster">
                    <button
                      type="button"
                      aria-label={t("Move caption and notes earlier")}
                      title={t("Move caption and notes earlier")}
                      disabled={at === 0}
                      onClick={() => move(-1)}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      aria-label={t("Move caption and notes later")}
                      title={t("Move caption and notes later")}
                      disabled={at === plan.length - 1}
                      onClick={() => move(1)}
                    >
                      <ArrowDown size={16} />
                    </button>
                  </div>
                </div>
                <label>
                  {t("Opening caption (optional)")}
                  <textarea
                    rows={3}
                    value={plan[at]?.caption ?? ""}
                    placeholder={promptFor(at)}
                    maxLength={180}
                    onChange={(e) => update({ caption: e.target.value })}
                  />
                  <small>
                    {plan[at]?.caption.length ?? 0}
                    {t(
                      "/180 · Your words go in the first panel exactly as written. Leave blank for the team.",
                    )}
                  </small>
                </label>
                <label>
                  {t("Illustration note (optional)")}
                  <textarea
                    rows={5}
                    value={plan[at]?.scene ?? ""}
                    maxLength={1000}
                    placeholder={t(
                      "Where is your character? What are they doing?",
                    )}
                    onChange={(e) => update({ scene: e.target.value })}
                  />
                  <small>
                    {t(
                      "This guides the artist. It won’t appear as text in the book.",
                    )}
                  </small>
                </label>
                <div className="row">
                  <button
                    type="button"
                    disabled={!at}
                    onClick={() => pick(at - 1)}
                  >
                    {t("Previous")}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      at === plan.length - 1 ? go("read") : pick(at + 1)
                    }
                  >
                    {at === plan.length - 1
                      ? t("Text preview")
                      : t("Next page")}{" "}
                    →
                  </button>
                </div>
              </section>
              <aside className="card stack">
                <h3>{t("Page notes")}</h3>
                <small>
                  {t(
                    "Pick any page. You can leave every page blank and review the team’s suggestions later.",
                  )}
                </small>
                {captions}
                <div className="plan-list">
                  {plan.map((p, i) => (
                    <button
                      type="button"
                      aria-pressed={i === at}
                      key={"slot-" + String(i + 1)}
                      onClick={() => pick(i)}
                    >
                      <b>{i + 1}</b>
                      <span>
                        {p.caption ||
                          p.scene ||
                          t("Let the team plan this page")}
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={plan.length >= offers.pro.pages}
                  onClick={() => {
                    resize(plan.length + 1);
                    pick(plan.length);
                  }}
                >
                  {t("+ Add page")}
                </button>
              </aside>
            </>
          )}
        </fieldset>
      )}
      <div className="row">
        <h3>{t("Your creative team")}</h3>
        <Link
          className="edit-link"
          href="/sample"
          target="_blank"
          rel="noreferrer"
        >
          {t("Try the Dandy editor ↗")}
        </Link>
      </div>
      <TeamStrip />
    </section>
  );
}
