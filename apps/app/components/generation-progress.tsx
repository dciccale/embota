import { sample as freeSample } from "@embota/backend/catalog";
import { bookLanguages, isBookLanguage } from "@embota/world-stories";
import { useLanguage } from "@/components/language";
import { generationStage, stages } from "./generation-stage";
import type { Story } from "./studio";
import { team } from "./team-desk";
import { TeamProgress } from "./team-progress";

function description(
  { t, lang, label }: ReturnType<typeof useLanguage>,
  stage: keyof typeof stages,
  { book, characters }: Story,
) {
  const count = book.targetPageCount;
  const length = count === 1 ? t("one page") : `${count} ${t("pages")}`;
  const languageName = isBookLanguage(book.language)
    ? bookLanguages[book.language]
    : book.language.toUpperCase();
  const cast = characters.map((c) => c.name).join(", ");
  const draft = t(
    "Using the character sheet and your page layouts to illustrate the story.",
  );
  return {
    narrate:
      lang === "es"
        ? `Convertimos tu idea en un cuento para lectores de ${book.ageGroup} ${book.ageGroup === 1 ? "año" : "años"}.`
        : `Turning your idea into a story for a ${book.ageGroup}-year-old reader.`,
    edit:
      lang === "es"
        ? `Adaptamos el cuento a ${length} y elegimos dónde cambiar de página.`
        : `Fitting the story into ${length} and choosing where to turn the page.`,
    readThrough: t(
      "Listening for long sentences and making the dialogue sound natural.",
    ),
    design:
      lang === "es"
        ? `Elegimos colores, ropa y detalles coherentes para todas las ilustraciones de estilo ${label(book.artStylePreset).toLowerCase()}.`
        : `Choosing colors, outfits and details that stay consistent across your ${book.artStylePreset.toLowerCase()} illustrations.`,
    sheet: cast
      ? lang === "es"
        ? `Reunimos a los personajes · ${cast}`
        : `Bringing the cast together · ${cast}`
      : t("Preparing a visual reference for every page."),
    storyboard:
      lang === "es"
        ? `Distribuimos las escenas y los textos en ${length}.`
        : `Arranging the scenes and captions across ${length}.`,
    review: t(
      "Checking that the dialogue, pictures and page turns tell the same story.",
    ),
    translate:
      lang === "es"
        ? `Traducimos tu cuento a ${languageName} conservando todas las ilustraciones.`
        : `Translating your story into ${languageName} while keeping every illustration intact.`,
    cover: t(
      "Bringing the title and characters together for the first impression.",
    ),
    coverQA: t("Comparing the cover with the character designs."),
    pageEdit: t("Updating the artwork using the character sheet."),
    pageCheck: t(
      "Comparing the new artwork with the scene and character designs.",
    ),
    pdf: t("Combining the cover, artwork and lettering into one book."),
    redraw: t("Preparing the new version for your library."),
    sample: draft,
    proof: draft,
    checks: t(
      "Reviewing the artwork for consistent characters and details across the book.",
    ),
    finals: t(
      "Each page is checked against the character sheet as the artwork comes in.",
    ),
  }[stage];
}

function PageProgress({ story }: { story: Story }) {
  const { t, lang } = useLanguage();
  const { book, pages } = story;
  const draft = book.status === "generating_drafts";
  const sample = book.edition === "preview";
  const targets = !sample
    ? pages
    : book.sampleRedrawn
      ? pages.filter((page) => page.activeVersionId)
      : pages.slice(0, freeSample.pages);
  if (
    !targets.length ||
    book.pendingRedraw ||
    book.activity ||
    (!draft && (book.status !== "generating_finals" || !book.coverKey))
  )
    return null;
  const states = targets.map((page) => {
    if (sample && page.status === "generating") return "waiting";
    if (page.version?.tier !== (draft ? "draft" : "final")) return "waiting";
    if (
      sample &&
      page.version.qaPassed === undefined &&
      !page.version.qaSkipped
    )
      return "checking";
    if (page.status === "ready" || page.status === "qa_flagged") return "done";
    return "checking";
  });
  const done = states.filter((s) => s === "done").length;
  return (
    <div className="page-progress">
      <strong>
        {done} {t("of")} {targets.length}{" "}
        {targets.length === 1 ? t("page") : t("pages")}{" "}
        {lang === "es" && targets.length === 1
          ? draft && !sample
            ? "dibujada"
            : "revisada"
          : draft && !sample
            ? t("drawn")
            : t("checked")}
      </strong>
      <div aria-hidden="true">
        {targets.map((page, i) => (
          <span key={page._id} data-progress={states[i]} />
        ))}
      </div>
    </div>
  );
}

export function GenerationProgress({ story }: { story: Story }) {
  const language = useLanguage();
  const { t, lang } = language;
  const { book, characters, pages } = story;
  const stage = generationStage(
    { ...book, hasNarration: !!book.narration, hasDesign: !!book.styleSheet },
    pages,
  );
  if (!stage) return null;
  const [lead, title] = stages[stage];
  const member = team.find(([id]) => id === lead);
  const planned =
    book.activity === "review" ? book.targetPageCount : pages.length;
  const milestones = {
    fox: book.keepNarration
      ? t("Your manuscript")
      : book.narration || lead === "owl"
        ? t("Draft written")
        : null,
    owl: book.keepNarration
      ? t("Your wording kept")
      : book.narration
        ? t("Story edited")
        : null,
    rabbit: characters.length
      ? `${characters.length} ${characters.length === 1 ? t("character") : t("characters")}`
      : null,
    bear: planned
      ? lang === "es"
        ? `${planned} ${planned === 1 ? "página planificada" : "páginas planificadas"}`
        : `${planned} ${planned === 1 ? t("page") : t("pages")} planned`
      : null,
  };
  return (
    <TeamProgress
      lead={lead}
      name={member ? t(member[1]) : "Embota"}
      title={t(title)}
      team={team.map(([id, name]) => ({
        id,
        name: t(name),
        done: milestones[id],
      }))}
      inLine={story.inLine}
    >
      <p>{description(language, stage, story)}</p>
      <PageProgress story={story} />
    </TeamProgress>
  );
}
