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
import { Invitations } from "@/components/invitations";
import { Studio, useTask } from "@/components/studio";

type Workspace = NonNullable<FunctionReturnType<typeof api.workspaces.current>>;
function Libraries({ active }: { active: Workspace }) {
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
      <h2>Workspaces</h2>
      <nav aria-label="Switch workspace">
        {results.map((item) => (
          <button
            type="button"
            className="workspace-option"
            key={item.workspaceId}
            aria-pressed={active.workspaceId === item.workspaceId}
            disabled={task.busy}
            onClick={() =>
              task.run(() => select({ workspaceId: item.workspaceId }))
            }
          >
            {item.personal ? <LockKeyhole size={18} /> : <Users size={18} />}
            <span>
              {item.name}
              <small>
                {item.personal ? "Private" : item.role}
                {item.isDefault ? " · Default" : ""}
              </small>
            </span>
            {active.workspaceId === item.workspaceId ? (
              <Check size={18} />
            ) : (
              <ChevronRight size={16} />
            )}
          </button>
        ))}
        {status === "CanLoadMore" && (
          <button type="button" onClick={() => loadMore(20)}>
            Show more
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
          New shared workspace
          <input
            name="name"
            required
            maxLength={64}
            placeholder="The García family"
          />
        </label>
        <button disabled={task.busy} className="primary" type="submit">
          <Plus size={16} /> Create workspace
        </button>
      </form>
      {task.notice}
    </aside>
  );
}
function Members({ active }: { active: Workspace }) {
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
      <h2>People</h2>
      <p className="quiet">
        Members can create, edit and export all books in this workspace. They
        can delete their own books. Admins can also rename the workspace, manage
        members and delete any book. Only the owner can assign roles, transfer
        ownership or delete the workspace.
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
                  {person.self ? " (you)" : ""}
                </strong>
                {person.email && <small>{person.email}</small>}
              </div>
            </div>
            <div className="row compact">
              {owner ? (
                <select
                  aria-label={"Role for " + person.name}
                  value={person.role}
                  disabled={task.busy}
                  onChange={(event) => {
                    const role =
                      event.target.value === "admin" ? "admin" : "member";
                    task.run(() => change({ ...target, role }));
                  }}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              ) : (
                <span className="badge">{person.role}</span>
              )}
              {owner && (
                <button
                  type="button"
                  disabled={task.busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Make " +
                          person.name +
                          " the owner? You will become an admin and lose control of ownership.",
                      )
                    )
                      task.run(() => transfer(target));
                  }}
                >
                  <Crown size={15} /> Transfer
                </button>
              )}
              {canRemove && (
                <button
                  type="button"
                  className="danger"
                  disabled={task.busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Remove " +
                          person.name +
                          " from this workspace? Their books will stay here.",
                      )
                    )
                      task.run(() => remove(target));
                  }}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        );
      })}
      {status === "CanLoadMore" && (
        <button type="button" onClick={() => loadMore(20)}>
          More people
        </button>
      )}
      {task.notice}
    </section>
  );
}
function Settings({ active }: { active: Workspace }) {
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
          {personal ? "Only you" : role}
          {active.isDefault ? " · Default workspace" : ""}
        </span>
        <h1>{name}</h1>
        <p>
          {personal
            ? "Only you can open these books. Create a shared workspace to write with others. Your private books stay here."
            : "Everyone here can see the books, character references and photos in this library. Your personal library stays private."}
        </p>
        <div className="row compact">
          <Link className="button primary" href="/">
            <Library size={16} /> Open books
          </Link>
          {!active.isDefault && (
            <button
              type="button"
              disabled={task.busy}
              onClick={() => task.run(() => setDefault({ workspaceId }))}
            >
              Make default
            </button>
          )}
        </div>
        {!personal && role !== "member" && (
          <details>
            <summary>Rename workspace</summary>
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
                Workspace name
                <input
                  key={name}
                  name="name"
                  defaultValue={name}
                  maxLength={64}
                  required
                />
              </label>
              <button type="submit" disabled={task.busy}>
                Save name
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
            <summary className="danger">Delete workspace</summary>
            <p>
              This permanently removes all books, artwork and exports for
              everyone. Transfer ownership first if you only want to leave.
            </p>
            <label>
              Type “{name}” to confirm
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
              Delete workspace and books
            </button>
          </details>
        ) : (
          <button
            className="danger"
            type="button"
            disabled={task.busy}
            onClick={() => {
              if (
                confirm(
                  "Leave " +
                    name +
                    "? You will lose access. The books will stay here.",
                )
              )
                task.run(() => leave({ workspaceId }));
            }}
          >
            Leave workspace
          </button>
        ))}
      {task.notice}
    </div>
  );
}
function Directory() {
  const active = useQuery(api.workspaces.current, {});
  if (!active) return <p>Opening workspaces…</p>;
  return (
    <div className="workspace-layout">
      <Libraries active={active} />
      <Settings active={active} key={active.workspaceId} />
    </div>
  );
}
export default function Workspaces() {
  return (
    <Studio>
      <Directory />
    </Studio>
  );
}
