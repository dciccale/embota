"use client";
import { api } from "@embota/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import { BookOpen, Crown, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useConfirmation } from "@/components/confirmation";
import { Invitations } from "@/components/invitations";
import { useLanguage } from "@/components/language";
import { type Library, LibraryPage } from "@/components/library";
import { OpeningBook } from "@/components/opening-book";
import { useTask } from "@/components/studio";

function Members({ library }: { library: Library }) {
  const { t, lang } = useLanguage();
  const ask = useConfirmation();
  const { workspaceId, role } = library;
  const { results, status, loadMore } = usePaginatedQuery(
    api.workspaces.members,
    { workspaceId },
    { initialNumItems: 20 },
  );
  const change = useMutation(api.workspaces.changeRole);
  const transfer = useMutation(api.workspaces.transfer);
  const remove = useMutation(api.workspaces.removeMember);
  const task = useTask();
  return (
    <section className="card stack">
      <h2>{t("People")}</h2>
      <p className="quiet">
        {t(
          "Members can create, edit, buy plans for and export all books in this library. They can delete their own books. Admins can also rename the library, manage members and delete any book. A book that someone moved here from a personal library stays under its author’s control. Only the owner can assign roles, transfer ownership or delete the library.",
        )}
      </p>
      {results.map((person) => {
        const target = { workspaceId, targetUserId: person.userId };
        const owner = role === "owner" && !person.self;
        const canRemove =
          owner || (role === "admin" && person.role === "member");
        return (
          <div key={person.membershipId} className="row member-line">
            <div className="person">
              <span className="initial">
                {person.name.charAt(0).toUpperCase()}
              </span>
              <div>
                <strong>
                  {person.name}
                  {person.self ? t(" (you)") : ""}
                </strong>
                {person.email && <small>{person.email}</small>}
              </div>
            </div>
            <div className="row compact">
              {owner ? (
                <select
                  aria-label={t("Role for ") + person.name}
                  value={person.role}
                  disabled={task.busy}
                  onChange={(event) => {
                    const role =
                      event.target.value === "admin" ? "admin" : "member";
                    task.run(() => change({ ...target, role }));
                  }}
                >
                  <option value="member">{t("Member")}</option>
                  <option value="admin">{t("Admin")}</option>
                </select>
              ) : (
                <span className="badge">{t(person.role)}</span>
              )}
              {owner && (
                <button
                  type="button"
                  disabled={task.busy}
                  onClick={async () => {
                    if (
                      await ask({
                        title:
                          lang === "es"
                            ? `¿Transferir la propiedad a ${person.name}?`
                            : `Make ${person.name} the owner?`,
                        description: t(
                          "You’ll become an admin. Only the new owner will be able to transfer ownership or delete the library.",
                        ),
                        accept: t("Transfer ownership"),
                        tone: "danger",
                      })
                    )
                      task.run(() => transfer(target));
                  }}
                >
                  <Crown size={15} /> {t("Transfer")}
                </button>
              )}
              {canRemove && (
                <button
                  type="button"
                  className="danger"
                  disabled={task.busy}
                  onClick={async () => {
                    if (
                      await ask({
                        title:
                          lang === "es"
                            ? `¿Quitar a ${person.name}?`
                            : `Remove ${person.name}?`,
                        description: t(
                          "They’ll lose access to this library. Their books will stay here.",
                        ),
                        accept: t("Remove member"),
                        tone: "danger",
                      })
                    )
                      task.run(() => remove(target));
                  }}
                >
                  {t("Remove")}
                </button>
              )}
            </div>
          </div>
        );
      })}
      {status === "CanLoadMore" && (
        <button type="button" onClick={() => loadMore(20)}>
          {t("More people")}
        </button>
      )}
      {task.notice}
    </section>
  );
}
function LibrarySettings({ library }: { library: Library }) {
  const { t, lang } = useLanguage();
  const ask = useConfirmation();
  const { workspaceId, role, name, personal, slug } = library;
  const rename = useMutation(api.workspaces.rename);
  const leave = useMutation(api.workspaces.leave);
  const remove = useMutation(api.workspaces.remove);
  const task = useTask();
  const [confirmation, setConfirmation] = useState("");
  return (
    <div className="library-settings stack">
      <section className="card stack workspace-intro">
        <span className="kicker">{personal ? t("Only you") : t(role)}</span>
        <h1>{personal ? t("Personal library") : name}</h1>
        <p>
          {personal
            ? t(
                "Only you can open these books. Create a shared library to write with others. Your private books stay here.",
              )
            : t(
                "Everyone here can see the books, character references and photos in this library. Your personal library stays private.",
              )}
        </p>
        <div className="row compact">
          <Link className="button primary" href={`/library/${slug}`}>
            <BookOpen size={16} /> {t("Open books")}
          </Link>
          {personal && (
            <Link className="button" href="/new-library">
              <Plus size={16} /> {t("New shared library")}
            </Link>
          )}
        </div>
        {!personal && role !== "member" && (
          <details>
            <summary>{t("Rename library")}</summary>
            <form
              className="inline-form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const value = String(new FormData(form).get("name"));
                task.run(async () => {
                  await rename({ workspaceId, name: value });
                  form.closest("details")?.removeAttribute("open");
                });
              }}
            >
              <label>
                {t("Library name")}
                <input
                  key={name}
                  name="name"
                  defaultValue={name}
                  maxLength={64}
                  required
                />
              </label>
              <button type="submit" disabled={task.busy}>
                {t("Save name")}
              </button>
            </form>
          </details>
        )}
      </section>
      {!personal && role !== "member" && (
        <Invitations
          workspaceId={workspaceId}
          owner={role === "owner"}
          key={role}
        />
      )}
      {!personal && <Members library={library} />}
      {!personal &&
        (role === "owner" ? (
          <details className="card stack">
            <summary className="danger">{t("Delete library")}</summary>
            <p>
              {t(
                "This permanently removes all books, artwork and exports for everyone. Transfer ownership first if you only want to leave.",
              )}
            </p>
            <label>
              {t("Type “")}
              {name}
              {t("” to confirm")}
              <input
                autoComplete="off"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="danger"
              disabled={task.busy || confirmation !== name}
              onClick={() =>
                task.run(() => remove({ workspaceId, confirmation }))
              }
            >
              {t("Delete library and books")}
            </button>
          </details>
        ) : (
          <button
            className="danger"
            type="button"
            disabled={task.busy}
            onClick={async () => {
              if (
                await ask({
                  title:
                    lang === "es" ? `¿Salir de ${name}?` : `Leave ${name}?`,
                  description: t(
                    "You’ll lose access to this library. Your books will stay here. To keep a book you moved here, move it back first.",
                  ),
                  accept: t("Leave library"),
                  tone: "danger",
                })
              )
                task.run(() => leave({ workspaceId }));
            }}
          >
            {t("Leave library")}
          </button>
        ))}
      {task.notice}
    </div>
  );
}
function SettingsLoading() {
  const { t } = useLanguage();
  return (
    <div className="library-settings card">
      <OpeningBook>{t("Opening library…")}</OpeningBook>
    </div>
  );
}
export default function Page() {
  return (
    <LibraryPage fallback={<SettingsLoading />}>
      {(library) => <LibrarySettings library={library} />}
    </LibraryPage>
  );
}
