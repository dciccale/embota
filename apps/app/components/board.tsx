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
} from "@embota/story-engine";
import { useMutation } from "convex/react";
import { GripVertical } from "lucide-react";
import { useState } from "react";
import { LayoutIcon } from "./composition";
import { type Story, useTask } from "./studio";
export type Scene = Page & { id: Story["pages"][number]["_id"] };
export function scenes(story: Story): Scene[] {
  return story.pages.map((page) => ({
    ...pageSchema.parse(page),
    id: page._id,
  }));
}
export function Fields({
  scene,
  onChange,
  characters,
  layout = false,
}: {
  scene: Scene;
  onChange: (scene: Scene) => void;
  characters: Story["characters"];
  layout?: boolean;
}) {
  function setLayout(next: Page["layout"]) {
    const removed = scene.vignettes.slice(counts[next]);
    if (
      removed.some((v) => v.bubbleText || v.imageryPrompt) &&
      !window.confirm(
        `This layout removes ${removed.length === 1 ? "the last panel and its text" : `the last ${removed.length} panels and their text`}. Change layout?`,
      )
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
          Layout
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
                  {layoutDescriptions[l]}
                </option>
              ))}
            </select>
          </span>
        </label>
      )}
      {scene.vignettes.map((panel, i) => {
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
            <legend>Panel {i + 1}</legend>
            <label>
              Dialogue or caption
              <textarea
                value={panel.bubbleText}
                maxLength={180}
                onChange={(e) => patch({ bubbleText: e.target.value })}
              />
            </label>
            <div className="fields">
              <label>
                Speaker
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
                  <option value="">Narrator</option>
                  {characters.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Position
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
                  <option>left</option>
                  <option>center</option>
                  <option>right</option>
                </select>
              </label>
            </div>
            <label>
              Scene
              <textarea
                rows={3}
                value={panel.imageryPrompt}
                maxLength={1000}
                required
                onChange={(e) => patch({ imageryPrompt: e.target.value })}
              />
            </label>
            <details>
              <summary>Characters in this panel</summary>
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
  onChange,
  story,
  index,
}: {
  scene: Scene;
  onChange: (s: Scene) => void;
  story: Story;
  index: number;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: scene.id });
  return (
    <article
      ref={setNodeRef}
      className="card stack"
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <div className="row">
        <h3>Page {index + 1}</h3>
        <button
          type="button"
          className="handle"
          {...attributes}
          {...listeners}
          aria-label={"Move page " + (index + 1)}
        >
          <GripVertical size={18} />
          Move
        </button>
      </div>
      <Fields
        scene={scene}
        characters={story.characters}
        onChange={onChange}
        layout={story.book.status === "awaiting_storyboard_approval"}
      />
    </article>
  );
}
export function Board({ story, close }: { story: Story; close?: () => void }) {
  const [revision, setRevision] = useState(story.book.revision);
  const [items, set] = useState(() => scenes(story));
  const save = useMutation(api.books.savePages),
    approve = useMutation(api.books.approve);
  const { notice, busy, run } = useTask();
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const bookId = story.book._id;
  function submit(drafts?: boolean) {
    run(async () => {
      const savedRevision = await save({
        bookId,
        revision,
        pages: items.map((p, i) => ({ ...p, pageNumber: i + 1 })),
      });
      setRevision(savedRevision);
      if (drafts !== undefined)
        await approve({ bookId, stage: "storyboard", drafts });
      close?.();
    });
  }
  return (
    <div className="stack narrow">
      <DndContext
        collisionDetection={closestCenter}
        sensors={sensors}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id)
            set(
              arrayMove(
                items,
                items.findIndex((i) => i.id === active.id),
                items.findIndex((i) => i.id === over.id),
              ),
            );
        }}
      >
        <SortableContext items={items} strategy={verticalListSortingStrategy}>
          {items.map((item, i) => (
            <Sortable
              key={item.id}
              index={i}
              story={story}
              scene={item}
              onChange={(scene) =>
                set(items.map((s) => (s.id === item.id ? scene : s)))
              }
            />
          ))}
        </SortableContext>
      </DndContext>
      <div className="bar">
        {notice}
        <div className="row">
          {close && (
            <button type="button" onClick={close}>
              Cancel
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => submit()}>
            Save changes
          </button>
          {!close && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => submit(false)}
              >
                {story.book.edition === "storybook"
                  ? "Approve & render final pages"
                  : "Skip drafts"}
              </button>
              {story.book.edition !== "storybook" && (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => submit(true)}
                >
                  Render drafts
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
