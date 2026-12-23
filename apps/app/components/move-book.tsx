"use client";
import { api } from "@embota/backend/api";
import type { Id } from "@embota/backend/dataModel";
import { useAction } from "convex/react";
import { Lock, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef } from "react";
import { useLanguage } from "@/components/language";
import { type Library, useLibraries } from "./library";
import { useTask } from "./studio";

// Share a finished book with a library, or bring it back to the personal one.
export function MoveBook({
  book,
  library,
}: {
  book: { _id: Id<"books">; title: string };
  library: Library;
}) {
  const { t, lang } = useLanguage();
  const { results } = useLibraries();
  const router = useRouter();
  const move = useAction(api.moves.move);
  const dialog = useRef<HTMLDialogElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const id = useId();
  const { busy, notice, run } = useTask();
  const sharing = library.personal;
  const targets = results.filter((item) => item.personal !== sharing);
  const title = `“${book.title}”`;
  function accept() {
    const target = sharing
      ? targets.find((item) => item.workspaceId === select.current?.value)
      : targets[0];
    if (!target) return;
    run(async () => {
      const slug = await move({
        bookId: book._id,
        workspaceId: target.workspaceId,
      });
      router.push(`/library/${slug}`);
    });
  }
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        {t("Move")}
      </button>
      <dialog
        ref={dialog}
        className="confirmation"
        aria-labelledby={id}
        onCancel={(event) => busy && event.preventDefault()}
      >
        <div className="confirmation-icon">
          {sharing ? (
            <Users size={24} aria-hidden="true" />
          ) : (
            <Lock size={24} aria-hidden="true" />
          )}
        </div>
        <h2 id={id}>
          {sharing
            ? lang === "es"
              ? `¿Compartir ${title}?`
              : `Share ${title}?`
            : lang === "es"
              ? `¿Devolver ${title} a tu biblioteca personal?`
              : `Move ${title} back to your personal library?`}
        </h2>
        {!sharing ? (
          <p>
            {lang === "es"
              ? `Volverá a ser privado. Las demás personas de ${library.name} ya no podrán abrirlo.`
              : `It will be private again. The other people in ${library.name} will no longer be able to open it.`}
          </p>
        ) : targets.length ? (
          <>
            <label>
              {t("Move to")}
              <select ref={select} disabled={busy}>
                {targets.map((item) => (
                  <option key={item.workspaceId} value={item.workspaceId}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <p>
              <strong>
                {t(
                  "Everyone in that library, now and later, will be able to open this book.",
                )}
              </strong>{" "}
              {t(
                "They can read it, download its latest PDF and see its characters and reference photos.",
              )}
            </p>
            <p>
              {t(
                "At first, only you can edit it. You can add editors on the book page. Only you can delete it or move it back to your personal library.",
              )}
            </p>
            <p>
              {t(
                "If you leave the library, the book stays there and its owner can edit it. If the owner deletes the library, the book is deleted too.",
              )}
            </p>
          </>
        ) : (
          <p>
            {t("You need a shared library first. It’s free.")}{" "}
            <Link href="/new-library">{t("New shared library")}</Link>
          </p>
        )}
        {notice}
        <div className="row">
          <button
            type="button"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            {t("Cancel")}
          </button>
          {targets.length > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={accept}
            >
              {sharing ? t("Move and share") : t("Make it private")}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
