"use client";
import { api } from "@embota/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import { FilePenLine } from "lucide-react";
import { Fragment, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/language";
import { type Story, useTask } from "./studio";

type Mode = "me" | "some" | "everyone";

function Choices({ story, close }: { story: Story; close: () => void }) {
  const { t } = useLanguage();
  const { book, library } = story;
  const { results, status, loadMore } = usePaginatedQuery(
    api.workspaces.members,
    { workspaceId: library.workspaceId },
    { initialNumItems: 20 },
  );
  const save = useMutation(api.books.setEditors);
  const { busy, notice, run } = useTask();
  const saved = book.editors;
  const [mode, setMode] = useState<Mode>(
    saved === "everyone" ? "everyone" : saved?.length ? "some" : "me",
  );
  const [chosen, choose] = useState<string[]>(
    saved && saved !== "everyone" ? saved : [],
  );
  const people = results.filter(
    (person) => !person.self && person.userId !== book.createdBy,
  );
  // People who left the library lose their place in the list.
  const picked = people
    .map((person) => person.userId)
    .filter((id) => chosen.includes(id));
  const modes = [
    ["me", t("Only me")],
    ["some", t("People I choose")],
    ["everyone", t("Everyone in this library")],
  ] as const;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          await save({
            bookId: book._id,
            editors: mode === "everyone" ? mode : mode === "some" ? picked : [],
          });
          close();
        });
      }}
    >
      <fieldset
        className="editor-choices"
        aria-label={t("Who can edit")}
        disabled={busy}
      >
        {modes.map(([id, text]) => (
          <Fragment key={id}>
            <label>
              <input
                type="radio"
                name="mode"
                checked={mode === id}
                onChange={() => setMode(id)}
              />
              {text}
            </label>
            {id === "some" && mode === "some" && (
              <div className="editor-people">
                {people.map((person) => (
                  <label key={person.userId}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(person.userId)}
                      onChange={(event) =>
                        choose(
                          event.target.checked
                            ? [...chosen, person.userId]
                            : chosen.filter((id) => id !== person.userId),
                        )
                      }
                    />
                    {person.name}
                  </label>
                ))}
                {status === "Exhausted" && !people.length && (
                  <p>{t("There is nobody else in this library yet.")}</p>
                )}
                {status === "CanLoadMore" && (
                  <button type="button" onClick={() => loadMore(20)}>
                    {t("More people")}
                  </button>
                )}
              </div>
            )}
          </Fragment>
        ))}
      </fieldset>
      <p>
        {t(
          "Editors can change the text and pictures and create PDFs. A new picture uses this book’s redraws first, then the editor’s own pack.",
        )}
      </p>
      <p>{t("They can’t delete the book, move it or choose editors.")}</p>
      {notice}
      <div className="row">
        <button type="button" disabled={busy} onClick={close}>
          {t("Cancel")}
        </button>
        <button
          type="submit"
          className="primary"
          disabled={
            busy ||
            (mode === "some" && (status !== "Exhausted" || !picked.length))
          }
        >
          {t("Save changes")}
        </button>
      </div>
    </form>
  );
}

// The author of a moved book decides which members can edit it.
export function Editors({ story }: { story: Story }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <FilePenLine size={16} /> {t("Who can edit")}
      </button>
      <dialog
        ref={dialog}
        className="confirmation"
        aria-labelledby={id}
        onClose={() => setOpen(false)}
      >
        <div className="confirmation-icon">
          <FilePenLine size={24} aria-hidden="true" />
        </div>
        <h2 id={id}>{t("Who can edit this book?")}</h2>
        {open && (
          <Choices story={story} close={() => dialog.current?.close()} />
        )}
      </dialog>
    </>
  );
}
