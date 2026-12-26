"use client";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@embota/backend/api";
import {
  counts,
  layoutDescriptions,
  layouts,
  type Page,
  pageSchema,
} from "@embota/world-stories";
import { useMutation } from "convex/react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/components/language";
import { LayoutIcon } from "./composition";
import { useConfirmation } from "./confirmation";
import {
  Art,
  type Asset,
  type Story,
  type useAssets,
  useTask,
  useUnsavedChanges,
} from "./studio";
export type Scene = Page & { id: Story["pages"][number]["_id"] };
export function scenes(story: Story): Scene[] {
  return story.pages.map((page) => ({
    ...pageSchema.parse(page),
    id: page._id,
  }));
}
export function Fields<T extends Page>({
  scene,
  onChange,
  characters,
  layout = false,
  panelIndex,
}: {
  scene: T;
  onChange: (scene: T) => void;
  characters: Pick<Story["characters"][number], "name" | "slug">[];
  panelIndex?: number;
  layout?: boolean;
}) {
  const { t, lang, label } = useLanguage();
  const ask = useConfirmation();
  async function setLayout(next: Page["layout"]) {
    const removed = scene.vignettes.slice(counts[next]);
    if (
      removed.some((v) => v.bubbleText || v.imageryPrompt) &&
      !(await ask({
        title: t("Change the page layout?"),
        description:
          lang === "es"
            ? `Se ${removed.length === 1 ? "eliminará la última viñeta" : `eliminarán las últimas ${removed.length} viñetas`}, con el texto y las notas de ilustración.`
            : `This will remove ${removed.length === 1 ? "the last panel" : `the last ${removed.length} panels`}, including the text and illustration notes.`,
        cancel: t("Keep layout"),
        accept: t("Change layout"),
        tone: "danger",
      }))
    )
      return;
    const vignettes = Array.from(
      { length: counts[next] },
      (_, i) =>
        scene.vignettes[i] ?? {
          vignetteId: crypto.randomUUID(),
          speaker: null,
          bubblePosition: null,
          bubbleText: "",
          narrationGoal: "Continue the story",
          charactersPresent: [],
          imageryPrompt: "",
        },
    );
    onChange({ ...scene, layout: next, vignettes });
  }
  return (
    <>
      {layout && (
        <label>
          {t("Layout")}
          <span className="layout-picker">
            <LayoutIcon layout={scene.layout} />
            <select
              value={scene.layout}
              onChange={(event) =>
                setLayout(pageSchema.shape.layout.parse(event.target.value))
              }
            >
              {layouts.map((l) => (
                <option key={l} value={l}>
                  {label(layoutDescriptions[l])}
                </option>
              ))}
            </select>
          </span>
        </label>
      )}
      {scene.vignettes.map((panel, i) => {
        if (panelIndex !== undefined && panelIndex !== i) return null;
        function patch(value: Partial<typeof panel>) {
          onChange({
            ...scene,
            vignettes: scene.vignettes.map((p, j) =>
              i === j ? { ...panel, ...value } : p,
            ),
          });
        }
        return (
          <fieldset key={panel.vignetteId}>
            {scene.vignettes.length > 1 && panelIndex === undefined && (
              <legend>
                {t("Panel")} {i + 1}
              </legend>
            )}
            <label>
              {t("Dialogue or caption")}
              <textarea
                value={panel.bubbleText}
                maxLength={180}
                onChange={(e) => patch({ bubbleText: e.target.value })}
              />
            </label>
            <div className="fields">
              <label>
                {t("Speaker")}
                <select
                  value={panel.speaker ?? ""}
                  onChange={(e) => {
                    const speaker = e.target.value || null;
                    patch({
                      speaker,
                      charactersPresent: speaker
                        ? Array.from(
                            new Set([...panel.charactersPresent, speaker]),
                          )
                        : panel.charactersPresent,
                    });
                  }}
                >
                  <option value="">{t("Narrator")}</option>
                  {characters.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Position")}
                <select
                  value={panel.bubblePosition ?? "center"}
                  onChange={(e) =>
                    patch({
                      bubblePosition:
                        e.target.value === "left"
                          ? "left"
                          : e.target.value === "right"
                            ? "right"
                            : "center",
                    })
                  }
                >
                  <option value="left">{t("left")}</option>
                  <option value="center">{t("center")}</option>
                  <option value="right">{t("right")}</option>
                </select>
              </label>
            </div>
            <label>
              {t("Illustration notes")}
              <textarea
                rows={3}
                value={panel.imageryPrompt}
                maxLength={1000}
                required
                onChange={(e) => patch({ imageryPrompt: e.target.value })}
              />
            </label>
            <details>
              <summary>{t("Characters in this panel")}</summary>
              {characters.map((c) => (
                <label key={c.slug}>
                  <input
                    type="checkbox"
                    checked={panel.charactersPresent.includes(c.slug)}
                    disabled={panel.speaker === c.slug}
                    onChange={(e) =>
                      patch({
                        charactersPresent: e.target.checked
                          ? [...panel.charactersPresent, c.slug]
                          : panel.charactersPresent.filter(
                              (id) => id !== c.slug,
                            ),
                      })
                    }
                  />
                  {c.name}
                </label>
              ))}
            </details>
          </fieldset>
        );
      })}
    </>
  );
}
function Sortable({
  scene,
  index,
  image,
  last,
  move,
  disabled,
}: {
  scene: Scene;
  index: number;
  image?: Asset;
  last: boolean;
  move: (from: number, to: number) => void;
  disabled: boolean;
}) {
  const { t, lang } = useLanguage();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: scene.id, disabled });
  const caption = scene.vignettes
    .map((v) => v.bubbleText)
    .join(" ")
    .trim();
  return (
    <article
      ref={setNodeRef}
      className="card order-item"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 1 : undefined,
      }}
    >
      <button
        type="button"
        className="handle icon-btn"
        disabled={disabled}
        {...attributes}
        {...listeners}
        aria-label={`${t("Move page")} ${index + 1}`}
      >
        <GripVertical size={18} />
      </button>
      {image ? (
        <Art image={image} alt="" />
      ) : (
        <LayoutIcon layout={scene.layout} />
      )}
      <div>
        <strong>
          {t("Page")} {index + 1}
        </strong>
        <p>{caption || scene.vignettes[0]?.imageryPrompt}</p>
      </div>
      <div className="move-controls">
        <button
          type="button"
          className="icon-btn"
          disabled={disabled || !index}
          aria-label={
            lang === "es"
              ? `Adelantar página ${index + 1}`
              : `Move page ${index + 1} earlier`
          }
          onClick={() => move(index, index - 1)}
        >
          <ArrowUp size={16} />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={disabled || last}
          aria-label={
            lang === "es"
              ? `Retrasar página ${index + 1}`
              : `Move page ${index + 1} later`
          }
          onClick={() => move(index, index + 1)}
        >
          <ArrowDown size={16} />
        </button>
      </div>
    </article>
  );
}

export function Board({
  story,
  asset,
  close,
}: {
  story: Story;
  asset: ReturnType<typeof useAssets>;
  close: () => void;
}) {
  const { t } = useLanguage();
  const [revision] = useState(story.book.revision);
  const [items, set] = useState(() => scenes(story));
  const save = useMutation(api.books.savePages);
  const { notice, busy, run } = useTask();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const stale = revision !== story.book.revision || !!story.pendingPlan;
  const dirty = items.some((item, i) => item.pageNumber !== i + 1);
  useUnsavedChanges(dirty);
  function move(from: number, to: number) {
    if (!busy && !stale && from >= 0 && to >= 0 && to < items.length)
      set(arrayMove(items, from, to));
  }
  function submit() {
    run(async () => {
      await save({
        bookId: story.book._id,
        revision,
        pages: items.map((p, i) => ({ ...p, pageNumber: i + 1 })),
      });
      close();
    });
  }
  return (
    <div className="stack narrow">
      <DndContext
        collisionDetection={closestCenter}
        sensors={sensors}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id)
            move(
              items.findIndex((i) => i.id === active.id),
              items.findIndex((i) => i.id === over.id),
            );
        }}
      >
        <SortableContext items={items} strategy={verticalListSortingStrategy}>
          {items.map((item, i) => {
            const key = story.pages.find((p) => p._id === item.id)?.version
              ?.imageKey;
            return (
              <Sortable
                key={item.id}
                index={i}
                scene={item}
                image={asset(key, "small")}
                last={i === items.length - 1}
                move={move}
                disabled={busy || stale}
              />
            );
          })}
        </SortableContext>
      </DndContext>
      <div className="bar">
        {notice}
        {stale && !busy && (
          <p className="error">
            {t("This book changed. Return to the editor and try again.")}
          </p>
        )}
        <div className="row">
          <button type="button" disabled={busy} onClick={close}>
            {dirty ? t("Discard changes") : t("Back to editor")}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!dirty || busy || stale}
            onClick={submit}
          >
            {t("Save page order")}
          </button>
        </div>
      </div>
    </div>
  );
}
