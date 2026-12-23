"use client";
import { api } from "@embota/backend/api";
import { libraryLimits } from "@embota/backend/catalog";
import type { Id } from "@embota/backend/dataModel";
import {
  useAction,
  useMutation,
  usePaginatedQuery,
  useQuery,
} from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { Copy, Mail, UserPlus } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/components/language";
import { useConfirmation } from "./confirmation";
import { useTask } from "./studio";

type Invite = FunctionReturnType<typeof api.invitations.invite>;
type Request = FunctionArgs<typeof api.invitations.invite>["request"];
export function Invitations({
  workspaceId,
  owner,
}: {
  workspaceId: Id<"workspaceAccounts">;
  owner: boolean;
}) {
  const { t, lang } = useLanguage();
  const ask = useConfirmation();
  const enabled = useQuery(api.invitations.emailEnabled, {});
  const send = useAction(api.invitations.invite);
  const revoke = useMutation(api.invitations.revoke);
  const { results, status, loadMore } = usePaginatedQuery(
    api.invitations.pending,
    { workspaceId },
    { initialNumItems: 10 },
  );
  const used = useQuery(api.invitations.usage, { workspaceId });
  const full = !!used && used >= libraryLimits.people;
  const task = useTask();
  const [created, setCreated] = useState<Invite | null>(null);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const sendEmail = Boolean(enabled) && !manual;
  const link = created
    ? window.location.origin + "/app/invitations#" + created.token
    : "";
  function issue(request: Request, form?: HTMLFormElement) {
    task.run(async () => {
      setCreated(null);
      setCopied(false);
      const result = await send({ workspaceId, request, sendEmail });
      setCreated(result);
      form?.reset();
    });
  }
  return (
    <section className="card stack">
      <div className="row">
        <h2>{t("Invite someone")}</h2>
        {!!used && (
          <span className="badge">
            {lang === "es"
              ? `${used} de ${libraryLimits.people} personas`
              : `${used} of ${libraryLimits.people} people`}
          </span>
        )}
      </div>
      <p className="quiet">
        {t(
          "Only the person who verifies the invited address can join. Share the link privately.",
        )}{" "}
        {t("Open invitations also count.")}
      </p>
      {full && (
        <p role="status">
          {t(
            "This library is full. Remove someone or revoke an invitation to make room.",
          )}
        </p>
      )}
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          issue(
            {
              email: String(data.get("email")),
              role: data.get("role") === "admin" ? "admin" : "member",
            },
            event.currentTarget,
          );
        }}
      >
        <label>
          {t("Email address")}
          <input
            name="email"
            type="email"
            maxLength={254}
            required
            autoComplete="off"
            placeholder="name@example.com"
          />
        </label>
        {owner && (
          <label>
            {t("Role")}
            <select name="role">
              <option value="member">{t("Member")}</option>
              <option value="admin">{t("Admin")}</option>
            </select>
          </label>
        )}
        <button
          type="submit"
          className="primary"
          disabled={task.busy || enabled === undefined || full}
        >
          <UserPlus size={16} />
          {sendEmail ? t("Send invite") : t("Create invite link")}
        </button>
      </form>
      {enabled && (
        <label>
          <input
            type="checkbox"
            checked={manual}
            onChange={(event) => setManual(event.target.checked)}
          />{" "}
          {t("Share links myself")}
        </label>
      )}
      {task.notice}
      {created && (
        <div className="invite-result stack" role="status">
          <strong>
            {created.delivery === "sent"
              ? t("Email queued for ")
              : created.delivery === "failed"
                ? t("Email delivery failed. Share this link with ")
                : t("Invitation ready for ")}
            {created.email}
          </strong>
          <small>
            {t("Expires")}{" "}
            {new Date(created.expiresAt).toLocaleDateString(lang)}
            {t(". Copy the link before leaving this page.")}
          </small>
          <input
            aria-label={t("Private invitation link")}
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <div className="row compact">
            <button
              type="button"
              onClick={() =>
                task.run(async () => {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                })
              }
            >
              <Copy size={16} />
              {copied ? t("Copied") : t("Copy link")}
            </button>
            <a
              className="button"
              href={
                "mailto:" +
                encodeURIComponent(created.email) +
                "?subject=" +
                encodeURIComponent(t("Join my Embota library")) +
                "&body=" +
                encodeURIComponent(
                  t(
                    "Join my library on Embota with this private link. Sign in with this email address.\n\n",
                  ) + link,
                )
              }
            >
              <Mail size={16} />
              {t("Open email draft")}
            </a>
            <button type="button" onClick={() => setCreated(null)}>
              {t("Done")}
            </button>
          </div>
        </div>
      )}
      {results.length > 0 && <h3>{t("Pending invitations")}</h3>}
      {results.map((item) => (
        <div key={item.inviteId} className="row member-line">
          <div>
            <strong>{item.email}</strong>
            <small>
              {t(item.role)} ·{" "}
              {item.deliveryState === "failed"
                ? t("Email failed · ")
                : item.deliveryState === "sent"
                  ? t("Email queued · ")
                  : ""}
              {t("Expires")} {new Date(item.expiresAt).toLocaleDateString(lang)}
            </small>
          </div>
          <div className="row compact">
            <button
              type="button"
              disabled={task.busy}
              onClick={async () => {
                if (
                  await ask({
                    title: t("Replace invitation?"),
                    description:
                      lang === "es"
                        ? `El enlace anterior para ${item.email} dejará de funcionar.`
                        : `The previous link for ${item.email} will stop working.`,
                    accept: t("Replace invitation"),
                  })
                )
                  issue({ inviteId: item.inviteId });
              }}
            >
              {sendEmail ? t("Resend") : t("Replace link")}
            </button>
            <button
              type="button"
              className="danger"
              disabled={task.busy}
              onClick={async () => {
                if (
                  await ask({
                    title: t("Revoke invitation?"),
                    description:
                      lang === "es"
                        ? `${item.email} ya no podrá unirse con este enlace.`
                        : `${item.email} will no longer be able to join using this link.`,
                    accept: t("Revoke invitation"),
                    tone: "danger",
                  })
                )
                  task.run(async () => {
                    await revoke({ workspaceId, inviteId: item.inviteId });
                    if (created?.email === item.email) setCreated(null);
                  });
              }}
            >
              {t("Revoke")}
            </button>
          </div>
        </div>
      ))}
      {status === "CanLoadMore" && (
        <button type="button" onClick={() => loadMore(10)}>
          {t("More invitations")}
        </button>
      )}
    </section>
  );
}
