"use client";
import type { Bible, Page, ratios } from "@embota/story-engine";
import { ChevronLeft, ChevronRight, Info, PencilLine } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { useLanguage } from "@/components/language";
import { Fields } from "./board";
import { LayoutIcon } from "./composition";
import { Preview } from "./spreads";
import { Art, type Asset } from "./studio";
import { Figure, hasScarf, scarfColor, Wireframe } from "./wireframe";

export const team = [
  ["fox", "Storyteller", "Story & dialogue"],
  ["owl", "Editor", "Pacing & read-through"],
  ["rabbit", "Designer", "Cast & palette"],
  ["bear", "Illustrator", "Panels & scenes"],
] as const;
type Role = (typeof team)[number][0];
export function TeamStrip({
  role,
  choose,
}: {
  role?: Role;
  choose?: (role: Role) => void;
}) {
  const { t } = useLanguage();
  return (
    <section className="creative-team" aria-label={t("Your creative team")}>
      {team.map(([animal, name, work]) => {
        const content = (
          <>
            <Image
              src={`/app/studio/${animal}.webp`}
              unoptimized
              width={80}
              height={80}
              alt=""
            />
            <span>
              <strong>{t(name)}</strong>
              <small>{t(work)}</small>
            </span>
          </>
        );
        return choose ? (
          <button
            type="button"
            className="team-member"
            key={animal}
            aria-pressed={animal === role}
            onClick={() => choose(animal)}
          >
            {content}
          </button>
        ) : (
          <div key={animal} className="team-member">
            {content}
          </div>
        );
      })}
    </section>
  );
}
type Cast = (Bible["characters"][number] & { artNote?: string })[];
type Props = {
  pages: Page[];
  cast: Cast;
  palette: Bible["styleSheet"];
  ratio: keyof typeof ratios;
  brief: string;
  original?: string;
  narration?: string;
  sheet?: Asset;
  sampleRedrawn?: boolean;
  samples?: ({
    image?: Asset;
    issues: string[];
    lowCaptions?: number[];
  } | null)[];
  locked?: boolean;
  updatePage: (i: number, page: Page) => void;
  updateNote: (slug: string, note: string) => void;
};
function SampleNotice({ issues }: { issues: string[] }) {
  const { t } = useLanguage();
  const lettering = issues.some((issue) => issue.startsWith("lettering:"));
  const identity = issues.some((issue) => issue.startsWith("identity:"));
  return (
    <div className="sample-notice" role="note">
      <Info size={18} aria-hidden="true" />
      <div>
        <strong>{t("Preview only.")}</strong>{" "}
        {t(
          "We redraw and check each final page, but some mistakes may remain.",
        )}
        {lettering && (
          <p>
            {t(
              "We spotted extra text in this picture. Editing the captions won’t remove it.",
            )}
          </p>
        )}
        {identity && (
          <p>
            {t(
              "Check the characters on this page against the Designer’s reference sheet.",
            )}
          </p>
        )}
        {!lettering && !identity && issues.length > 0 && (
          <p>
            {t(
              "We spotted a possible mismatch between this picture and the scene notes.",
            )}
          </p>
        )}
      </div>
    </div>
  );
}
function Source({ title, text }: { title: string; text?: string }) {
  return text ? (
    <details className="source-copy">
      <summary>{title}</summary>
      <p>{text}</p>
    </details>
  ) : null;
}
function words(text: string) {
  return text.trim().split(/\s+/u).filter(Boolean).length;
}
export function TeamDesk({
  pages,
  cast,
  palette,
  ratio,
  brief,
  original,
  narration,
  sheet,
  sampleRedrawn,
  samples,
  locked,
  updatePage,
  updateNote,
}: Props) {
  const { t } = useLanguage();
  const [role, choose] = useState<Role>("bear");
  const [at, setAt] = useState(0);
  const [panel, setPanel] = useState(0);
  const [person, select] = useState(0);
  const [sketch, showSketch] = useState(false);
  const page = pages[at],
    character = cast[person];
  if (!page || !character) return null;
  const frame = Math.min(panel, page.vignettes.length - 1);
  const active = page.vignettes[frame];
  const sample = samples?.[at];
  const photo = sample?.image;
  const isSample = !!sample;
  const name = (slug: string | null) =>
    cast.find((c) => c.slug === slug)?.name ?? t("Narrator");
  const script = pages.map((p) =>
    p.vignettes
      .map((v) => v.bubbleText)
      .join(" ")
      .trim(),
  );
  const totalWords = words(script.join(" "));
  const panelCount = pages.reduce((n, p) => n + p.vignettes.length, 0);
  function open(i: number, view: Role, index = 0) {
    setAt(i);
    setPanel(index);
    choose(view);
    showSketch(false);
  }
  function movePanel(page: Page, step: number) {
    const next = frame + step;
    const vignettes = page.vignettes.slice();
    const [item] = vignettes.splice(frame, 1);
    if (!item || next < 0 || next > vignettes.length) return;
    vignettes.splice(next, 0, item);
    updatePage(at, { ...page, vignettes });
    setPanel(next);
  }
  const pager = (
    <div className="page-nav">
      <button
        type="button"
        className="icon-btn"
        disabled={!at}
        aria-label={t("Previous page")}
        onClick={() => open(at - 1, role)}
      >
        <ChevronLeft size={18} />
      </button>
      <strong>
        {t("Page")} {at + 1} {t("of")} {pages.length}
      </strong>
      <button
        type="button"
        className="icon-btn"
        disabled={at === pages.length - 1}
        aria-label={t("Next page")}
        onClick={() => open(at + 1, role)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
  const strip = (
    <div className="page-track">
      {pages.map((p, i) => (
        <button
          type="button"
          aria-pressed={i === at}
          key={p.pageNumber}
          aria-label={`${t("View page")} ${i + 1}`}
          onClick={() => open(i, role)}
        >
          <LayoutIcon layout={p.layout} />
          {p.pageNumber}
        </button>
      ))}
    </div>
  );
  return (
    <div className="team-desk stack">
      <TeamStrip role={role} choose={choose} />
      {role === "rabbit" ? (
        <div className="desk">
          <section className="stack card">
            <span className="kicker">{t("Visual direction")}</span>
            <h2>{palette.artStyle}</h2>
            <div className="ink-colors">
              {Array.from(new Set(palette.hexPalette))
                .filter((hex) => /^#[0-9a-f]{6}$/i.test(hex))
                .map((color) => (
                  <span
                    key={color}
                    style={{ backgroundColor: color }}
                    title={color}
                  />
                ))}
            </div>
            <p>{palette.palette.join(" · ")}</p>
            <p>
              {palette.mood} · {palette.world}
            </p>
            <Source
              title={t("Rendering notes")}
              text={palette.renderingNotes}
            />
            {sheet && (
              <>
                <Art image={sheet} alt={t("Sample character sheet")} />
                <small>
                  {sampleRedrawn
                    ? t(
                        "The free redraw is complete. Further changes apply to the paid book.",
                      )
                    : t(
                        "Save your character notes, then use Redraw sample above to update this sheet and the sample pages.",
                      )}
                </small>
              </>
            )}
          </section>
          <section className="stack card">
            <h3>{t("Direct the cast")}</h3>
            <div className="cast-tabs">
              {cast.map((c, i) => (
                <button
                  type="button"
                  key={c.slug}
                  aria-pressed={person === i}
                  onClick={() => select(i)}
                >
                  {c.name}
                  {c.artNote?.trim() && <PencilLine size={14} />}
                </button>
              ))}
            </div>
            <div>
              <span className="kicker">
                {character.name} · {t(character.role)}
              </span>
              <p>{character.description}</p>
            </div>
            <div className="cast-rough">
              <Figure character={character} />
              <div className="stack">
                <small>
                  {t(
                    "Rough guide · Final details come with the character sheet.",
                  )}
                </small>
                {hasScarf(character) && (
                  <label>
                    {t("Scarf color")}
                    <input
                      type="color"
                      value={scarfColor(character)}
                      disabled={
                        locked ||
                        (character.artNote
                          ?.replace(/Scarf color #[a-f0-9]{6}\.?/gi, "")
                          .trim().length ?? 0) > 478
                      }
                      onChange={(event) => {
                        const rest = character.artNote
                          ?.replace(/Scarf color #[a-f0-9]{6}\.?/gi, "")
                          .trim();
                        updateNote(
                          character.slug,
                          [`Scarf color ${event.target.value}.`, rest]
                            .filter(Boolean)
                            .join(" "),
                        );
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
            <label>
              {t("Your changes for")} {character.name}
              <textarea
                rows={4}
                maxLength={500}
                disabled={locked}
                value={character.artNote ?? ""}
                placeholder={t(
                  "Make the scarf deep blue with white dots. Keep the gold horns.",
                )}
                onChange={(e) => updateNote(character.slug, e.target.value)}
              />
            </label>
            <small>
              {t("Describe how")} {character.name}{" "}
              {t(
                "should look throughout the book. These notes override the original design. For a change in just one panel, use Illustrator.",
              )}
            </small>
            <div className="cast-tabs">
              {pages.map(
                (p, i) =>
                  p.vignettes.some((v) =>
                    v.charactersPresent.includes(character.slug),
                  ) && (
                    <button
                      type="button"
                      key={p.pageNumber}
                      onClick={() =>
                        open(
                          i,
                          "bear",
                          p.vignettes.findIndex((v) =>
                            v.charactersPresent.includes(character.slug),
                          ),
                        )
                      }
                    >
                      {t("Page")} {i + 1} ↗
                    </button>
                  ),
              )}
            </div>
          </section>
        </div>
      ) : role === "owl" ? (
        <div className="desk">
          <section className="card stack reading-copy">
            <span className="kicker">{t("Read the book aloud")}</span>
            <h2>{t("Page turns")}</h2>
            {pages.map((p, i) => {
              const length = words(script[i] ?? "");
              const crowded = p.vignettes.findIndex(
                (v) =>
                  v.bubbleText.length > (p.vignettes.length > 1 ? 95 : 145),
              );
              return (
                <div className="reading-beat" key={p.pageNumber}>
                  <div className="row">
                    <strong>
                      {t("Page")} {i + 1} · {length}{" "}
                      {length === 1 ? t("word") : t("words")}
                    </strong>
                    <button
                      type="button"
                      onClick={() => open(i, "fox", Math.max(0, crowded))}
                    >
                      {t("Edit page")} {i + 1} ↗
                    </button>
                  </div>
                  {p.vignettes.map(
                    (v) =>
                      v.bubbleText && (
                        <p key={v.vignetteId}>
                          {v.speaker && <b>{name(v.speaker)} </b>}
                          {v.bubbleText}
                        </p>
                      ),
                  )}
                  {!length && (
                    <small>
                      {t(
                        "Silent page · Check that the picture tells the story.",
                      )}
                    </small>
                  )}
                  {crowded >= 0 && (
                    <small>
                      {t("Panel")} {crowded + 1}{" "}
                      {t(
                        "has a long line. Try a shorter phrase or a larger panel.",
                      )}
                    </small>
                  )}
                </div>
              );
            })}
          </section>
          <aside className="card stack">
            <h3>
              {totalWords} {t(totalWords === 1 ? "word" : "words")} ·{" "}
              {panelCount} {t(panelCount === 1 ? "panel" : "panels")}
            </h3>
            <p>
              {t(
                "Each bar shows how much you’ll read on that page. Select a page to revise its wording.",
              )}
            </p>
            <div className="rhythm">
              {script.map((s, i) => (
                <button
                  type="button"
                  key={pages[i]?.pageNumber}
                  onClick={() => open(i, "fox")}
                  aria-label={`${t("Edit page")} ${i + 1}, ${words(s)} ${t(words(s) === 1 ? "word" : "words")}`}
                >
                  <span>{i + 1}</span>
                  <span
                    style={{
                      width:
                        Math.max(
                          2,
                          (words(s) / Math.max(1, ...script.map(words))) * 100,
                        ) + "%",
                    }}
                  />
                  <span>{words(s)}</span>
                </button>
              ))}
            </div>
            <Source
              title={original ? t("Edited manuscript") : t("Source manuscript")}
              text={narration}
            />
            <small>
              {t(
                "Word counts and line lengths update as you edit. These are reading suggestions. They don’t change your text.",
              )}
            </small>
          </aside>
        </div>
      ) : (
        <div className="desk review-editor">
          <div className="canvas">
            <div className="stage">
              {pager}
              {photo && !sketch ? (
                <>
                  <div className="proof marked" data-preview={t("Preview")}>
                    <Preview
                      scene={page}
                      image={photo}
                      lowCaptions={sample.lowCaptions}
                    />
                  </div>
                  <SampleNotice issues={sample.issues} />
                </>
              ) : (
                <Wireframe
                  page={page}
                  cast={cast}
                  ratio={ratio}
                  selected={frame}
                  pick={setPanel}
                />
              )}
              {photo && (
                <button type="button" onClick={() => showSketch(!sketch)}>
                  {sketch ? t("Show sample artwork") : t("Show rough layout")}
                </button>
              )}
              <small className="hint">
                {photo && !sketch
                  ? sampleRedrawn
                    ? t(
                        "Text updates immediately. Further picture changes apply to the paid book.",
                      )
                    : t(
                        "Text updates immediately. To update the pictures, save your changes and choose Redraw sample above.",
                      )
                  : t(
                      "Select a panel to edit it. The guides show placement and speakers. Final art will differ.",
                    )}
              </small>
            </div>
            {strip}
          </div>
          <aside className="card stack page-inspector">
            <span className="kicker">
              {role === "fox"
                ? t("Storyteller · Printed words")
                : t("Illustrator · Storyboard")}
            </span>
            <h3>
              {role === "fox" ? t("Tell the story") : t("Direct this page")}
            </h3>
            <div className="cast-tabs">
              {page.vignettes.map((v, i) => (
                <button
                  type="button"
                  key={v.vignetteId}
                  aria-pressed={frame === i}
                  onClick={() => setPanel(i)}
                >
                  {t("Panel")} {i + 1}
                </button>
              ))}
            </div>
            {role === "fox" ? (
              <>
                <small>
                  {t(
                    "Edit the exact words readers will see. Leave a line blank for a silent panel.",
                  )}
                </small>
                {page.vignettes.map((v, i) => (
                  <label
                    className={i === frame ? "focused-line" : ""}
                    key={v.vignetteId}
                  >
                    {t("Panel")} {i + 1} · {name(v.speaker)}
                    <textarea
                      rows={3}
                      disabled={locked}
                      maxLength={180}
                      value={v.bubbleText}
                      onFocus={() => setPanel(i)}
                      onChange={(e) =>
                        updatePage(at, {
                          ...page,
                          vignettes: page.vignettes.map((prev, index) =>
                            index === i
                              ? { ...prev, bubbleText: e.target.value }
                              : prev,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <button type="button" onClick={() => choose("bear")}>
                  {t("Change speakers & scenes →")}
                </button>
                <Source
                  title={t("Your original idea or manuscript")}
                  text={brief}
                />
                <Source
                  title={t("Storyteller’s first draft")}
                  text={original}
                />
                {brief !== narration && (
                  <Source title={t("Edited manuscript")} text={narration} />
                )}
              </>
            ) : (
              <>
                {!isSample && page.vignettes.length > 1 && (
                  <div className="cast-tabs">
                    <button
                      type="button"
                      disabled={locked || frame === 0}
                      onClick={() => movePanel(page, -1)}
                    >
                      {t("← Move earlier")}
                    </button>
                    <button
                      type="button"
                      disabled={locked || frame === page.vignettes.length - 1}
                      onClick={() => movePanel(page, 1)}
                    >
                      {t("Move later →")}
                    </button>
                  </div>
                )}
                {isSample && (
                  <small>
                    {t(
                      "The layout is fixed to fit this illustration. You can still change its words and scene notes.",
                    )}
                  </small>
                )}
                <fieldset className="page-fields" disabled={locked}>
                  <Fields
                    scene={page}
                    layout={!isSample}
                    characters={cast}
                    panelIndex={frame}
                    onChange={(next) => {
                      setPanel(
                        next.vignettes.length > page.vignettes.length
                          ? page.vignettes.length
                          : Math.min(frame, next.vignettes.length - 1),
                      );
                      updatePage(at, next);
                    }}
                  />
                </fieldset>
                <Source
                  title={t("Purpose of this panel")}
                  text={active?.narrationGoal}
                />
                <button type="button" onClick={() => choose("rabbit")}>
                  {t("Review character designs →")}
                </button>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
