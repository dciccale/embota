"use client";
import type { Bible, Page, ratios } from "@embota/story-engine";
import { ChevronLeft, ChevronRight, PencilLine } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { Fields } from "./board";
import { LayoutIcon } from "./composition";
import { Preview } from "./spreads";
import { Art } from "./studio";
import { Figure, hasScarf, scarfColor, Wireframe } from "./wireframe";

const team = [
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
  return (
    <section className="creative-team" aria-label="Your creative team">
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
              <strong>{name}</strong>
              <small>{work}</small>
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
  sheet?: string;
  images?: (string | undefined)[];
  illustrated?: boolean[];
  locked?: boolean;
  updatePage: (i: number, page: Page) => void;
  updateNote: (slug: string, note: string) => void;
};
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
  images,
  illustrated,
  locked,
  updatePage,
  updateNote,
}: Props) {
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
  const photo = images?.[at];
  const isSample = !!illustrated?.[at];
  const name = (slug: string | null) =>
    cast.find((c) => c.slug === slug)?.name ?? "Narrator";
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
        aria-label="Previous page"
        onClick={() => open(at - 1, role)}
      >
        <ChevronLeft size={18} />
      </button>
      <strong>
        Page {at + 1} of {pages.length}
      </strong>
      <button
        type="button"
        className="icon-btn"
        disabled={at === pages.length - 1}
        aria-label="Next page"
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
          aria-label={`View page ${i + 1}`}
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
            <span className="kicker">Visual direction</span>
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
            <Source title="Rendering notes" text={palette.renderingNotes} />
            {sheet && (
              <>
                <Art url={sheet} alt="Sample character sheet" />
                <small>
                  Sample artwork stays as drawn. New notes apply to the next
                  character sheet.
                </small>
              </>
            )}
          </section>
          <section className="stack card">
            <h3>Direct the cast</h3>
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
                {character.name} · {character.role}
              </span>
              <p>{character.description}</p>
            </div>
            <div className="cast-rough">
              <Figure character={character} />
              <div className="stack">
                <small>
                  Rough guide · Final details come with the character sheet.
                </small>
                {hasScarf(character) && (
                  <label>
                    Scarf color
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
              Your changes for {character.name}
              <textarea
                rows={4}
                maxLength={500}
                disabled={locked}
                value={character.artNote ?? ""}
                placeholder="Make the scarf deep blue with white dots. Keep the gold horns."
                onChange={(e) => updateNote(character.slug, e.target.value)}
              />
            </label>
            <small>
              Your changes override conflicting design details. They apply
              across the book when the next character sheet is drawn.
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
                      Page {i + 1} ↗
                    </button>
                  ),
              )}
            </div>
          </section>
        </div>
      ) : role === "owl" ? (
        <div className="desk">
          <section className="card stack reading-copy">
            <span className="kicker">Read the book aloud</span>
            <h2>Page turns</h2>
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
                      Page {i + 1} · {length} {length === 1 ? "word" : "words"}
                    </strong>
                    <button
                      type="button"
                      onClick={() => open(i, "fox", Math.max(0, crowded))}
                    >
                      Edit page {i + 1} ↗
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
                      Silent page · Check that the picture tells the story.
                    </small>
                  )}
                  {crowded >= 0 && (
                    <small>
                      Panel {crowded + 1} has a long line. Try a shorter phrase
                      or a larger panel.
                    </small>
                  )}
                </div>
              );
            })}
          </section>
          <aside className="card stack">
            <h3>
              {totalWords} words · {panelCount} panels
            </h3>
            <p>
              Each bar shows how much you’ll read on that page. Select a page to
              revise its wording.
            </p>
            <div className="rhythm">
              {script.map((s, i) => (
                <button
                  type="button"
                  key={pages[i]?.pageNumber}
                  onClick={() => open(i, "fox")}
                  aria-label={`Edit page ${i + 1}, ${words(s)} words`}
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
              title={original ? "Edited manuscript" : "Source manuscript"}
              text={narration}
            />
            <small>
              Word counts and line lengths update as you edit. These are reading
              suggestions. They don’t change your text.
            </small>
          </aside>
        </div>
      ) : (
        <div className="desk review-editor">
          <div className="canvas">
            <div className="stage">
              {pager}
              {photo && !sketch ? (
                <div className="proof marked">
                  <Preview scene={page} url={photo} />
                </div>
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
                  {sketch ? "Show sample artwork" : "Show rough layout"}
                </button>
              )}
              <small className="hint">
                {photo && !sketch
                  ? "Sample artwork · Text updates here. Picture changes come with the final art."
                  : "Select a panel to edit it. The guides show placement and speakers. Final art will differ."}
              </small>
            </div>
            {strip}
          </div>
          <aside className="card stack page-inspector">
            <span className="kicker">
              {role === "fox"
                ? "Storyteller · Printed words"
                : "Illustrator · Storyboard"}
            </span>
            <h3>{role === "fox" ? "Tell the story" : "Direct this page"}</h3>
            <div className="cast-tabs">
              {page.vignettes.map((v, i) => (
                <button
                  type="button"
                  key={v.vignetteId}
                  aria-pressed={frame === i}
                  onClick={() => setPanel(i)}
                >
                  Panel {i + 1}
                </button>
              ))}
            </div>
            {role === "fox" ? (
              <>
                <small>
                  Edit the exact words readers will see. Leave a line blank for
                  a silent panel.
                </small>
                {page.vignettes.map((v, i) => (
                  <label
                    className={i === frame ? "focused-line" : ""}
                    key={v.vignetteId}
                  >
                    Panel {i + 1} · {name(v.speaker)}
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
                  Change speakers &amp; scenes →
                </button>
                <Source title="Your original idea or manuscript" text={brief} />
                <Source title="Storyteller’s first draft" text={original} />
                {brief !== narration && (
                  <Source title="Edited manuscript" text={narration} />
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
                      ← Move earlier
                    </button>
                    <button
                      type="button"
                      disabled={locked || frame === page.vignettes.length - 1}
                      onClick={() => movePanel(page, 1)}
                    >
                      Move later →
                    </button>
                  </div>
                )}
                {isSample && (
                  <small>
                    The layout is fixed to fit this illustration. You can still
                    change its words and scene notes.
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
                  title="Purpose of this panel"
                  text={active?.narrationGoal}
                />
                <button type="button" onClick={() => choose("rabbit")}>
                  Review character designs →
                </button>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
