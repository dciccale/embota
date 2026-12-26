import { type AspectRatio, ratios } from "@embota/press";
import { geometry, type Page } from "@embota/world-stories";
import { Bird, sketchKind, Truck } from "./cast-sketch";
import { useLanguage } from "./language";

type Panel = Page["vignettes"][number];
type Character = {
  slug: string;
  name: string;
  description: string;
  artNote?: string;
};
type Cast = Character[];
export function hasScarf(character: Character) {
  return /scarf|bufanda|pañuelo/i.test(
    `${character.description} ${character.artNote ?? ""}`,
  );
}
const tones: Record<string, string> = {
  blue: "#356dae",
  azul: "#356dae",
  red: "#c94d3b",
  rojo: "#c94d3b",
  roja: "#c94d3b",
  green: "#237656",
  verde: "#237656",
  yellow: "#e2b237",
  amarilla: "#e2b237",
  pink: "#db7195",
  rosa: "#db7195",
  purple: "#7954ba",
  morada: "#7954ba",
};
export function scarfColor(character: Character) {
  for (const text of [character.artNote ?? "", character.description]) {
    const phrase = text.match(
      /[^.,;\n]*(?:scarf|bufanda|pañuelo)[^.,;\n]*/i,
    )?.[0];
    const hex = phrase?.match(/#[a-f0-9]{6}\b/i)?.[0];
    if (hex) return hex;
    const term = phrase
      ?.toLowerCase()
      .split(/\s+/)
      .find((t) => Object.hasOwn(tones, t));
    if (term) return tones[term];
  }
  return "#c9b796";
}
function Setting({ notes }: { notes: string }) {
  const inside =
    /inside|room|kitchen|bakery|cocina|interior|habitación|panadería|dormitorio|baño/i.test(
      notes,
    );
  const water = /\b(lake|sea|water|river|ocean|mar|río|lago|agua)\b/i.test(
    notes,
  );
  const forest = /\b(forest|woods|pines?|bosque|pinos?)\b/i.test(notes);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 180"
      preserveAspectRatio="none"
      className="sketch-setting"
      data-outdoors={!inside}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {inside ? (
        <>
          <path d="M22 19 L24 143 L303 143 L305 20 M24 143 L-10 176 M302 143 L334 176 M4 161 H317 M64 144 l-26 37 M145 144 l-6 44 M236 143 l23 42" />
          <path d="M223 48 h52 v59 h-52z M226 51 h46 v52 h-46z M249 53 v49 M226 79 h45 M215 109 h67 M33 97 H112 V143 H34z M31 96 l84 -1 M38 92 q-6 -19 5 -19 h9 q8 0 3 19z M61 94 q5 -12 18 -12 t18 12" />
        </>
      ) : (
        <>
          <path
            d="M-5 128 Q58 88 124 120 T330 112 V184 H-5Z"
            fill="currentColor"
            fillOpacity=".08"
          />
          <path d="M-5 156 Q91 104 212 142 T343 136 M-5 158 Q95 106 209 143" />
          <path d="M185 78 q10 -12 22 -6 q12 -23 31 -6 q16 -3 23 10Z M30 94 q12 -10 18 -5 q9 -14 22 -3 q13 -2 17 7Z" />
          <path d="M132 83 q9 -1 13 4 q1 -6 11 -7" />
          {forest ? (
            <path
              d="M25 146V98 M25 60L5 92H15L1 114H49L35 92H45Z M292 138V98 M292 67L276 94H284L271 113H314L301 94H309Z"
              fill="#d5ddc8"
            />
          ) : water ? (
            <path d="M0 148 H320 M2 158 h42 m32 4 h48 m51 6 h72 M70 174h62 M249 154h70 M5 166h19" />
          ) : (
            <path d="M26 148 l4 -50 m-2 22 l-10 -11 m12 0 l12 -11 M28 124 C-10 121 8 83 21 79 Q36 49 48 85 Q65 111 33 120 M293 137 V93 m0 6 l-11 -7 M292 109 C252 96 294 59 300 69 Q332 107 293 109 M49 159l-5 -6 m5 6 l5 -9 M262 164l5 -9 m-5 9 l-3 -7" />
          )}
        </>
      )}
    </svg>
  );
}

export function Figure({
  character,
  active = false,
  notes = "",
  facing = "right",
}: {
  character: Character;
  active?: boolean;
  notes?: string;
  facing?: "left" | "right";
}) {
  const asleep = /sleep|snooz|asleep|duerme|dormid|ojos cerrados/i.test(notes);
  const kind = sketchKind(character.description, character.name);
  const animal = kind === "animal";
  const hat = /\bhat\b|sombrero|gorro/i.test(character.description);
  const moving = /running|runs|walk|follow|corre|sigue|camina/i.test(notes);
  const surprise = /shak|gasp|surpris|tembl|sobresalt|sorprend/i.test(notes);
  if (kind === "truck" || kind === "monsterTruck" || kind === "bird") {
    const props = {
      description: character.description,
      notes,
      asleep,
      surprise,
    };
    const flip = kind === "bird" ? facing === "right" : facing === "left";
    return (
      <svg
        viewBox="0 0 120 100"
        preserveAspectRatio="xMidYMax meet"
        aria-hidden="true"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
        data-kind={kind}
      >
        {active && (
          <path
            d="M7 27l-5 -3 M10 22l-5 -7 M15 20l-1 -8"
            stroke="#147769"
            strokeWidth="3"
          />
        )}
        <g transform={flip ? "translate(120 0) scale(-1 1)" : undefined}>
          {kind === "bird" ? (
            <Bird {...props} />
          ) : (
            <Truck {...props} monster={kind === "monsterTruck"} />
          )}
        </g>
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 80 110"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      fill="none"
    >
      <ellipse
        cx="40"
        cy="101"
        rx="33"
        ry="4"
        fill="currentColor"
        opacity=".14"
        stroke="none"
      />
      {asleep && <path d="M60 22 h8 l-8 9 h8 M49 11h6l-6 7h6" />}
      {surprise && <path d="M64 20l6 -4 m-4 9l8 1 M10 22l-5 -3 m5 9l-7 1" />}
      <g
        transform={
          asleep
            ? "translate(40 73) rotate(-68) scale(.67) translate(-40 -54)"
            : moving
              ? "rotate(10 40 77)"
              : undefined
        }
      >
        {animal && <path d="M30 81 Q5 96 5 69 Q14 80 25 65" fill="#dbded6" />}
        <path
          d={
            moving
              ? "M32 79 l-13 13 -7 -3 q0 6 8 9 l18 -15 M45 81 l18 14 8 -1 -11 7 -19 -15"
              : "M32 79 l-3 19 -8 2 q-2 4 13 1 l4 -20 M46 81 l5 19 q18 3 10 -2 l-6 -1 -3 -20"
          }
        />
        <path
          d={
            active
              ? "M30 50 Q12 59 10 69 M54 51 Q67 56 70 35 m-1 0 l-4 -5 m5 6 l4 -7"
              : "M30 50 Q13 58 16 72 M53 50 Q67 60 65 72"
          }
        />
        <path
          d="M30 47 Q18 61 22 81 Q41 87 59 80 Q57 57 50 46Z"
          fill={active ? "#a5c9bf" : "#dfded5"}
        />
        <path
          d="M31 51 q-5 17 -4 24 M29 57 l6 -6 M26 70 l11 -12 M26 77 l9 -10 M26 81 l8 -8"
          opacity=".4"
        />
        <path
          d="M21 32 C14 2 60 4 60 29 Q65 52 38 50 Q23 50 21 32Z"
          fill="#fffcf2"
        />
        {animal ? (
          <path
            d="M21 24 L16 6 L30 14 M48 12 L60 4 L57 21 M40 29 Q59 23 63 33 Q67 45 45 43"
            fill="#fffcf2"
          />
        ) : !hat ? (
          <path
            d="M19 24 Q10 13 23 12 Q22 -1 37 7 Q51 -1 56 11 Q72 14 60 28 Q47 23 43 14 Q35 24 19 24Z"
            fill="currentColor"
            fillOpacity=".27"
          />
        ) : (
          <path d="M15 21 H65 L53 15 Q42 -7 28 15Z" fill="#e2d9bf" />
        )}
        <path
          d={
            asleep
              ? "M28 28 q3 4 7 0 M46 28 q3 4 7 0 M37 38 q5 4 11 -1"
              : surprise
                ? "M32 27 v3 M49 26 v3 M39 38 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0"
                : "M32 27 v3 M49 26 v3 M37 38 q5 4 11 -1"
          }
          strokeWidth="2.6"
        />
        {hasScarf(character) && (
          <>
            <path
              d="M26 46 Q38 53 54 46 L56 52 Q40 59 25 52Z M28 52 l-13 9 -5 -5 16 -9"
              fill={scarfColor(character)}
            />
            <path
              d="M31 51h.2 M39 53h.2 M47 52h.2 M18 55h.2"
              stroke="white"
              strokeWidth="2.4"
            />
          </>
        )}
      </g>
    </svg>
  );
}
function CastMarks({ panel, cast }: { panel: Panel; cast: Cast }) {
  const people = panel.charactersPresent
    .map((id) => cast.findIndex((c) => c.slug === id))
    .filter((i) => i >= 0);
  const speaker = people.findIndex((i) => cast[i]?.slug === panel.speaker);
  if (speaker >= 0) {
    const target =
      panel.bubblePosition === "left"
        ? 0
        : panel.bubblePosition === "right"
          ? people.length - 1
          : Math.floor(people.length / 2);
    people.splice(target, 0, ...people.splice(speaker, 1));
  }
  return (
    <span
      className="sketch-actors"
      style={{
        justifyContent:
          people.length === 1 && panel.speaker
            ? (panel.bubblePosition ?? "center")
            : "center",
      }}
    >
      {people.map((i, n) => (
        <span
          className="sketch-person"
          data-speaking={cast[i]?.slug === panel.speaker}
          key={cast[i]?.slug ?? n}
        >
          {cast[i] && (
            <Figure
              character={cast[i]}
              notes={panel.imageryPrompt}
              facing={n === 0 ? "right" : "left"}
              active={cast[i]?.slug === panel.speaker}
            />
          )}
          <span>{cast[i]?.name}</span>
        </span>
      ))}
    </span>
  );
}
export function Wireframe({
  page,
  cast,
  ratio,
  selected,
  pick,
}: {
  page: Page;
  cast: Cast;
  ratio: AspectRatio;
  selected?: number;
  pick?: (i: number) => void;
}) {
  const { t } = useLanguage();
  return (
    <div
      className="sketch-page"
      style={{ aspectRatio: ratios[ratio].replace(":", " / ") }}
    >
      {page.vignettes.map((panel, i) => {
        const { x, y, w, h } = geometry(page.layout, i);
        const style = {
          gridColumn: `${Math.round(x * 6) + 1} / span ${Math.round(w * 6)}`,
          gridRow: `${Math.round(y * 2) + 1} / span ${Math.round(h * 2)}`,
        };
        const content = (
          <>
            <Setting notes={panel.imageryPrompt} />
            {panel.bubbleText && (
              <span
                data-position={panel.bubblePosition}
                className={
                  panel.speaker ? "sketch-line speech-line" : "sketch-line"
                }
                style={{
                  alignSelf:
                    panel.bubblePosition === "left"
                      ? "flex-start"
                      : panel.bubblePosition === "right"
                        ? "flex-end"
                        : "center",
                }}
              >
                {panel.bubbleText}
              </span>
            )}
            <CastMarks panel={panel} cast={cast} />
            <span className="frame-index">{i + 1}</span>
          </>
        );
        return pick ? (
          <button
            type="button"
            className="sketch-frame"
            style={style}
            key={panel.vignetteId}
            aria-pressed={i === selected}
            aria-label={`${t("Edit panel")} ${i + 1}. ${panel.bubbleText || panel.imageryPrompt}`}
            onClick={() => pick(i)}
          >
            {content}
          </button>
        ) : (
          <div className="sketch-frame" style={style} key={panel.vignetteId}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
