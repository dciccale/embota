"use client";
import { api } from "@embota/backend/api";
import {
  type Brief,
  compositionLabels,
  compositions,
} from "@embota/story-engine";
import { Reader } from "@embota/ui/components/reader";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  FilePenLine,
  Layers,
  Settings2,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language";
import { Billing } from "./billing";
import { type Story, useUnsavedChanges } from "./studio";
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
export function Draft({ story }: { story: Story }) {
  const { t, label, readerLabels } = useLanguage();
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
  function resize(n: number) {
    if (n < 1 || n > 20) return;
    if (
      n < plan.length &&
      plan.slice(n).some((p) => p.caption || p.scene) &&
      !confirm(t("Remove the notes and text on these pages?"))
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
  const paragraphs = data.userPrompt
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const units =
    paragraphs.length < plan.length
      ? paragraphs.flatMap((p) => p.split(/(?<=[.!?。！？])\s+/u))
      : paragraphs;
  const count = Math.min(units.length, plan.length);
  const suggestions = plan.map((_, i) =>
    !data.keepNarration || i >= count
      ? ""
      : units
          .slice(
            Math.ceil((i * units.length) / count),
            Math.ceil(((i + 1) * units.length) / count),
          )
          .join(" "),
  );
  const canSplit =
    suggestions.some(Boolean) &&
    suggestions.every((line) => line.length <= 180);
  function splitManuscript() {
    if (
      plan.some((p) => p.caption) &&
      !confirm(
        t(
          "Replace all opening captions with the current manuscript? Your illustration notes will stay.",
        ),
      )
    )
      return;
    change({
      pagePlan: plan.map((p, i) => ({ ...p, caption: suggestions[i] ?? "" })),
    });
    pick(0);
    go("plan");
  }
  function promptFor(i: number) {
    if (plan.length === 1) return t("What moment brings this story to life?");
    if (!i) return t("Where does your story begin?");
    if (i === plan.length - 1) return t("How does the story end?");
    if (i === Math.floor(plan.length / 2)) return t("What changes everything?");
    return i < plan.length / 2
      ? t("What does your character want?")
      : t("What does your character do next?");
  }
  const lines = plan.map((page, i) => page.caption || suggestions[i]);
  const tabs = [
    ["write", t("Story"), FilePenLine],
    ["plan", t("Page plan"), Layers],
    ["read", t("Preview"), BookOpen],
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
        <Billing story={story} disabled={dirty || saving || stale} />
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
      {locked && <p>{t("Resume or cancel checkout to unlock this draft.")}</p>}
      {tab === "read" ? (
        <section className="stage">
          <Reader
            labels={readerLabels}
            pages={[
              <div className="paper-cover" key="title">
                <span>{t("Working title")}</span>
                <h2>{title}</h2>
                {!data.keepNarration && (
                  <div>
                    {data.userPrompt.length > 200
                      ? data.userPrompt.slice(0, 200) + "…"
                      : data.userPrompt}
                  </div>
                )}
                <small>
                  {plan.length} {t("pages ·")} {label(data.artStylePreset)}
                </small>
              </div>,
              ...plan.map((p, i) => (
                <div className="paper-page" key={"page-" + String(i + 1)}>
                  <small>
                    {t("Page")} {i + 1}
                  </small>
                  <p>{lines[i] || p.scene || promptFor(i)}</p>
                  {lines[i] && p.scene && <em>{p.scene}</em>}
                  <button
                    type="button"
                    onClick={() => {
                      pick(i);
                      go("plan");
                    }}
                  >
                    {t("Edit page")} {i + 1}
                  </button>
                </div>
              )),
            ]}
          />
          <p className="hint">
            {plan.every((p) => !p.caption && !p.scene) && !data.keepNarration
              ? t(
                  "Turn the page for writing prompts. Choose Edit page to add your own words, or let the storyteller expand your idea when you ask the team to plan your book.",
                )
              : t(
                  "Text preview · Unwritten pages show suggestions. Only your captions are fixed when you ask the team to plan your book.",
                )}
          </p>
        </section>
      ) : (
        <fieldset disabled={locked} className="desk">
          {tab === "write" ? (
            <>
              <div className="sheet stack">
                <label>
                  {t("Book title")}
                  <input
                    value={data.title}
                    maxLength={140}
                    onChange={(e) => change({ title: e.target.value })}
                    placeholder={t("Give your book a title")}
                  />
                </label>
                <div className="segmented">
                  <button
                    type="button"
                    aria-pressed={!data.keepNarration}
                    onClick={() => change({ keepNarration: false })}
                  >
                    {t("Start with an idea")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={data.keepNarration}
                    onClick={() => change({ keepNarration: true })}
                  >
                    {t("Use my manuscript")}
                  </button>
                </div>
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
                <small>
                  {data.keepNarration
                    ? t(
                        "Separate paragraphs with a line break to sketch page turns.",
                      )
                    : t(
                        "We’ll expand this idea into a story when you ask the team to plan your book. You can keep writing for free.",
                      )}
                </small>
                {data.keepNarration &&
                  data.userPrompt.trim() &&
                  (canSplit ? (
                    <>
                      <button type="button" onClick={splitManuscript}>
                        {t("Copy manuscript into page captions")}
                      </button>
                      <small>
                        {t(
                          "Each caption is editable. Later changes to the manuscript won’t replace your captions.",
                        )}
                      </small>
                    </>
                  ) : (
                    <small>
                      {t(
                        "For editable captions, add more pages or shorten each section to 180 characters or less. Your full manuscript stays here.",
                      )}
                    </small>
                  ))}
                <button
                  type="button"
                  className="next-action"
                  onClick={() => go("plan")}
                >
                  {t("Plan individual pages →")}
                </button>
              </div>
              <aside className="card stack">
                <h3>
                  <Settings2 size={21} /> {t("Book settings")}
                </h3>
                <label>
                  {t("Illustration style")}
                  <select
                    value={label(data.artStylePreset)}
                    onChange={(e) => change({ artStylePreset: e.target.value })}
                  >
                    {[
                      "Gouache",
                      "Watercolor",
                      "Paper cutout",
                      "Colored pencil",
                      "Vintage comic",
                    ].map((v) => (
                      <option key={v} value={v}>
                        {label(v)}
                      </option>
                    ))}
                  </select>
                </label>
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
                      {Array.from({ length: 20 }, (_, i) => (
                        <option key={String(i + 1)}>{i + 1}</option>
                      ))}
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
                  {t("Language")}
                  <select
                    value={data.language}
                    onChange={(e) => change({ language: e.target.value })}
                  >
                    {Object.entries({
                      en: "English",
                      es: "Español",
                      fr: "Français",
                      de: "Deutsch",
                      it: "Italiano",
                      pt: "Português",
                      ca: "Català",
                    }).map(([v, n]) => (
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
                  {t("Opening caption")}
                  <textarea
                    rows={3}
                    value={plan[at]?.caption ?? ""}
                    placeholder={lines[at] || promptFor(at)}
                    maxLength={180}
                    onChange={(e) => update({ caption: e.target.value })}
                  />
                </label>
                <label>
                  {t("What should the illustration show?")}
                  <textarea
                    rows={5}
                    value={plan[at]?.scene ?? ""}
                    maxLength={1000}
                    placeholder={t(
                      "Where is your character? What are they doing?",
                    )}
                    onChange={(e) => update({ scene: e.target.value })}
                  />
                </label>
                <p>
                  {plan[at]?.caption.length ?? 0}
                  {t(
                    "/180 characters · We keep your opening caption. Leave it blank for the storyteller.",
                  )}
                </p>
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
                      ? t("Preview book")
                      : t("Next page")}{" "}
                    →
                  </button>
                </div>
              </section>
              <aside className="card stack">
                <h3>{t("Page plan")}</h3>
                {canSplit &&
                  plan.some((p, i) => !p.caption && suggestions[i]) && (
                    <button type="button" onClick={splitManuscript}>
                      {t("Copy manuscript into captions")}
                    </button>
                  )}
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
                        {p.caption || p.scene || suggestions[i] || promptFor(i)}
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={plan.length >= 20}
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
      <div className="studio-note">
        <Sparkles size={20} />
        <p>
          {options?.used
            ? t(
                "Your illustrated trial has been used. Keep writing, rearranging and previewing this draft for free.",
              )
            : t(
                "One free preview per verified account. Review each page with the team, edit the dialogue and direct your characters. Then ask for up to two illustrated pages before you pay.",
              )}{" "}
          {t("Final books start at €9.99, paid once.")}
        </p>
      </div>
    </section>
  );
}
