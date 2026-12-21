"use client";
import { api } from "@embota/backend/api";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Check,
  ChevronRight,
  Crown,
  Library,
  LockKeyhole,
  Plus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useConfirmation } from "@/components/confirmation";
import { Invitations } from "@/components/invitations";
import { useLanguage } from "@/components/language";
import { OpeningBook } from "@/components/opening-book";
import { Studio, useTask } from "@/components/studio";

type Workspace = NonNullable<FunctionReturnType<typeof api.workspaces.current>>;
function Libraries({ active }: { active: Workspace }) {
  const { t } = useLanguage();
  const { results, status, loadMore } = usePaginatedQuery(
    api.workspaces.list,
    {},
    { initialNumItems: 20 },
  );
  const select = useMutation(api.workspaces.select);
  const create = useMutation(api.workspaces.create);
  const task = useTask();
  return (
    <aside className="card stack library-picker">
      <h2>{t("Workspaces")}</h2>
      <nav aria-label={t("Switch workspace")}>
        {results.map((item) => {
          const { workspaceId } = item;
          const label = (
            <>
              {item.personal ? <LockKeyhole size={18} /> : <Users size={18} />}
              <span>
                {item.personal ? t("Personal library") : item.name}
                <small>
                  {item.personal ? t("Private") : t(item.role)}
                  {item.isDefault ? t(" · Default") : ""}
                </small>
              </span>
            </>
          );
          return active.workspaceId === workspaceId ? (
            <div
              className="workspace-option"
              key={workspaceId}
              aria-current="true"
            >
              {label}
              <Check size={18} />
            </div>
          ) : (
            <button
              type="button"
              className="workspace-option"
              key={workspaceId}
              disabled={task.busy}
              onClick={() => task.run(() => select({ workspaceId }))}
            >
              {label}
              <ChevronRight size={16} />
            </button>
          );
        })}
        {status === "CanLoadMore" && (
          <button type="button" onClick={() => loadMore(20)}>
            {t("Show more")}
          </button>
        )}
      </nav>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const name = String(new FormData(form).get("name"));
          task.run(async () => {
            await create({ name });
            form.reset();
          });
        }}
      >
        <label>
          {t("New shared workspace")}
          <input
            name="name"
            required
            maxLength={64}
            placeholder={t("The García family")}
          />
        </label>
        <button disabled={task.busy} className="primary" type="submit">
          <Plus size={16} /> {t("Create workspace")}
        </button>
      </form>
      {task.notice}
    </aside>
  );
}
function Members({ active }: { active: Workspace }) {
  const { t, lang } = useLanguage();
  const ask = useConfirmation();
  const { workspaceId, role } = active;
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
          "Members can create, edit and export all books in this workspace. They can delete their own books. Admins can also rename the workspace, manage members and delete any book. Only the owner can assign roles, transfer ownership or delete the workspace.",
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
                          "You’ll become an admin. Only the new owner will be able to transfer ownership or delete the workspace.",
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
                          "They’ll lose access to this workspace. Their books will stay here.",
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
function Settings({ active }: { active: Workspace }) {
  const { t, lang } = useLanguage();
  const ask = useConfirmation();
  const { workspaceId, role, name, personal } = active;
  const rename = useMutation(api.workspaces.rename);
  const setDefault = useMutation(api.workspaces.setDefault);
  const leave = useMutation(api.workspaces.leave);
  const remove = useMutation(api.workspaces.remove);
  const task = useTask();
  const [confirmation, setConfirmation] = useState("");
  return (
    <div className="stack workspace-detail">
      <section className="card stack workspace-intro">
        <span className="kicker">
          {personal ? t("Only you") : t(role)}
          {active.isDefault ? t(" · Default workspace") : ""}
        </span>
        <h1>{personal ? t("Personal library") : name}</h1>
        <p>
          {personal
            ? t(
                "Only you can open these books. Create a shared workspace to write with others. Your private books stay here.",
              )
            : t(
                "Everyone here can see the books, character references and photos in this library. Your personal library stays private.",
              )}
        </p>
        <div className="row compact">
          <Link className="button primary" href="/">
            <Library size={16} /> {t("Open books")}
          </Link>
          {!active.isDefault && (
            <button
              type="button"
              disabled={task.busy}
              onClick={() => task.run(() => setDefault({ workspaceId }))}
            >
              {t("Make default")}
            </button>
          )}
        </div>
        {!personal && role !== "member" && (
          <details>
            <summary>{t("Rename workspace")}</summary>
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
                {t("Workspace name")}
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
      {!personal && <Members active={active} />}
      {!personal &&
        (role === "owner" ? (
          <details className="card stack">
            <summary className="danger">{t("Delete workspace")}</summary>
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
              {t("Delete workspace and books")}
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
                    "You’ll lose access to this workspace. Your books will stay here.",
                  ),
                  accept: t("Leave workspace"),
                  tone: "danger",
                })
              )
                task.run(() => leave({ workspaceId }));
            }}
          >
            {t("Leave workspace")}
          </button>
        ))}
      {task.notice}
    </div>
  );
}
function DirectoryLoading() {
  const { t } = useLanguage();
  return (
    <div className="workspace-layout">
      <aside className="card stack library-picker">
        <h2>{t("Workspaces")}</h2>
        <div className="skeleton book-meta-line" />
      </aside>
      <div className="card">
        <OpeningBook>{t("Opening workspaces…")}</OpeningBook>
      </div>
    </div>
  );
}
function Directory() {
  const active = useQuery(api.workspaces.current, {});
  if (!active) return <DirectoryLoading />;
  return (
    <div className="workspace-layout">
      <Libraries active={active} />
      <Settings active={active} key={active.workspaceId} />
    </div>
  );
}
export default function Workspaces() {
  return (
    <Studio fallback={<DirectoryLoading />}>
      <Directory />
    </Studio>
  );
}
