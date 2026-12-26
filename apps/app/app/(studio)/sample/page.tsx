"use client";
import type { Bible, Page } from "@embota/world-stories";
import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/components/language";
import { Studio } from "@/components/studio";
import { TeamDesk } from "@/components/team-desk";

const cast: Bible["characters"] = [
  {
    slug: "dandy",
    name: "Dandy",
    role: "protagonist",
    description:
      "A round green dragon with golden horns, a cream belly and a red scarf with white dots. His tail curls into a nest when he sleeps.",
  },
  {
    slug: "molly",
    name: "Molly",
    role: "supporting",
    description:
      "A little girl with low pigtails, a pink cardigan and a sunny yellow dress. She has flour on both elbows.",
  },
];
const palette: Bible["styleSheet"] = {
  artStyle: "Gouache on warm paper",
  mood: "Playful, with soft edges",
  world: "Buttercup Valley in the morning",
  palette: ["Fern", "Honey", "Poppy", "Sky", "Cream"],
  hexPalette: ["#638564", "#e8b44d", "#bf463b", "#99c9d4", "#f8eaca"],
  renderingNotes:
    "Keep the brush marks visible. Use warm bakery light and leave the top of each scene quiet for the words.",
};
function line(
  id: string,
  text: string,
  goal: string,
  notes: string,
  people = ["dandy"],
  speaker: string | null = null,
): Page["vignettes"][number] {
  return {
    vignetteId: id,
    bubbleText: text,
    narrationGoal: goal,
    imageryPrompt: notes,
    charactersPresent: people,
    speaker,
    bubblePosition: speaker === "molly" ? "right" : speaker ? "left" : "center",
  };
}
const sample: Page[] = [
  {
    pageNumber: 1,
    layout: "wide-top",
    vignettes: [
      line(
        "a",
        "Dandy could sleep through a thunderstorm.",
        "Introduce the sleepy dragon.",
        "Dandy snoozes beneath the willow in Buttercup Valley.",
      ),
      line(
        "b",
        "GRRRRRUMBLE!",
        "Interrupt the quiet.",
        "One eye opens. A buttercup shakes beside Dandy’s tummy.",
      ),
      line(
        "c",
        "Oh. It’s you.",
        "Reveal the source of the noise.",
        "Dandy looks down at his rumbling belly.",
        ["dandy"],
        "dandy",
      ),
    ],
  },
  {
    pageNumber: 2,
    layout: "split-vertical",
    vignettes: [
      line(
        "d",
        "He tried one daisy. Crunch!",
        "Try a tiny snack.",
        "A daisy disappears between Dandy’s teeth.",
      ),
      line(
        "e",
        "Then a warm, buttery smell came skipping over the hill.",
        "Lead Dandy to the village.",
        "Dandy follows a ribbon of scent down the hill.",
      ),
    ],
  },
  {
    pageNumber: 3,
    layout: "single",
    vignettes: [
      line(
        "f",
        "Look, Dandy! I saved you the very first slice!",
        "Molly shares the picnic pie.",
        "Inside the bakery, Molly holds out a plate to Dandy.",
        ["dandy", "molly"],
        "molly",
      ),
    ],
  },
];

export default function Sample() {
  const { t } = useLanguage();
  const [pages, setPages] = useState(sample);
  const [notes, setNotes] = useState<Record<string, string>>({});
  return (
    <Studio>
      <section className="workshop">
        <div className="work-title">
          <div>
            <span className="kicker">
              {t("Practice book · Three-page excerpt")}
            </span>
            <h1>{t("Dandy’s first slice")}</h1>
            <p>
              {t(
                "Try editing a panel or changing Dandy’s scarf. Changes stay here until you leave. Your free preview stays available.",
              )}
            </p>
          </div>
          <div className="cluster">
            <button
              type="button"
              onClick={() => {
                setPages(sample);
                setNotes({});
              }}
            >
              {t("Reset sample")}
            </button>
            <Link className="button primary" href="/books/new">
              {t("Start my book →")}
            </Link>
          </div>
        </div>
        <TeamDesk
          pages={pages}
          ratio="square"
          cast={cast.map((c) => ({ ...c, artNote: notes[c.slug] }))}
          palette={palette}
          brief="A hungry dragon wakes up on the morning of the village picnic."
          original="Dandy was asleep by the willow. He woke up to a loud noise. It was his own tummy. He followed a lovely smell to the bakery, where Molly had saved him a slice of pie."
          narration="Dandy could sleep through a thunderstorm. But this morning, under the willow in Buttercup Valley, he heard a sound that opened one eye. Then the other. GRRRRRUMBLE! He looked down at his tummy. “Oh,” said Dandy. “It’s you.” He tried one daisy. Crunch! Then a warm, buttery smell came skipping over the hill. At the bakery window stood Molly. “Look, Dandy! I saved you the very first slice!”"
          updatePage={(index, page) =>
            setPages((prev) => prev.map((p, i) => (i === index ? page : p)))
          }
          updateNote={(slug, note) =>
            setNotes((prev) => ({ ...prev, [slug]: note }))
          }
        />
      </section>
    </Studio>
  );
}
