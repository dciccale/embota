"use client";
import { UserButton, useUser } from "@clerk/nextjs";
import { api } from "@embota/backend/api";
import { useConvexAuth, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BookOpen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ClerkReady } from "@/components/clerk-ready";
import { LanguageSwitcher, useLanguage } from "@/components/language";
import { OpeningBook } from "@/components/opening-book";
import { useTask } from "@/components/studio";

const key = "embota.pendingInvitation";
function Waiting() {
  const { t } = useLanguage();
  return <OpeningBook>{t("Checking your invitation…")}</OpeningBook>;
}
function Join({ token }: { token: string }) {
  const { t } = useLanguage();
  const inspect = useMutation(api.invitations.preview);
  const accept = useMutation(api.invitations.accept);
  const [info, setInfo] =
    useState<FunctionReturnType<typeof api.invitations.preview>>();
  const { user } = useUser();
  const router = useRouter();
  const task = useTask();
  useEffect(() => {
    let active = true;
    inspect({ token })
      .then((value) => {
        if (active) setInfo(value);
      })
      .catch(() => {
        if (active) setInfo(null);
      });
    return () => {
      active = false;
    };
  }, [inspect, token]);
  if (info === undefined) return <Waiting />;
  if (!info)
    return (
      <p role="alert">
        {t(
          "This link is no longer available. Ask the person who invited you for a new one.",
        )}
      </p>
    );
  return (
    <>
      <h1>
        {t("Join")} {info.name}
      </h1>
      <p>
        {t("You’ll join as")}{" "}
        {info.role === "admin" ? t("an admin") : t("a member")}
        {t(". You can edit shared books. Your personal library stays private.")}
      </p>
      <div className="person">
        <UserButton />
        <span>{user?.primaryEmailAddress?.emailAddress}</span>
      </div>
      <small>
        {t(
          "Use the address that received this invitation. You can switch accounts from your profile above.",
        )}
      </small>
      {task.notice}
      <button
        type="button"
        className="primary"
        disabled={task.busy}
        onClick={() =>
          task.run(async () => {
            const { slug } = await accept({ token });
            sessionStorage.removeItem(key);
            router.replace(`/library/${slug}`);
          })
        }
      >
        {t("Join library")}
      </button>
    </>
  );
}
export default function Invitation() {
  const { t } = useLanguage();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [token, setToken] = useState<string>();
  useEffect(() => {
    const fragment = location.hash.slice(1);
    if (fragment) {
      history.replaceState(history.state, "", location.pathname);
      sessionStorage.removeItem(key);
      if (/^[A-Za-z0-9_-]{43}$/.test(fragment))
        sessionStorage.setItem(key, fragment);
    }
    setToken(sessionStorage.getItem(key) ?? "");
  }, []);
  return (
    <main className="invitation-page stack">
      <div className="row">
        <Link href="/" className="brand">
          <BookOpen />
          embota
        </Link>
        <LanguageSwitcher />
      </div>
      <section className="card stack">
        <span className="kicker">{t("Library invitation")}</span>
        {token === undefined || isLoading ? (
          <ClerkReady fallback={<Waiting />}>
            <Waiting />
          </ClerkReady>
        ) : !token ? (
          <p>{t("Open the complete invitation link you received.")}</p>
        ) : isAuthenticated ? (
          <Join token={token} />
        ) : (
          <>
            <h1>{t("Write together")}</h1>
            <p>
              {t(
                "Sign in or create an account with the email address that received the invitation. You’ll see the library before joining.",
              )}
            </p>
            <a
              className="button primary"
              href="/app/sign-in?redirect_url=%2Fapp%2Finvitations"
            >
              {t("Sign in")}
            </a>
            <a
              className="button"
              href="/app/sign-up?redirect_url=%2Fapp%2Finvitations"
            >
              {t("Create an account")}
            </a>
          </>
        )}
        <Link
          href="/"
          className="quiet"
          onClick={() => sessionStorage.removeItem(key)}
        >
          {t("Cancel and return to Embota")}
        </Link>
      </section>
    </main>
  );
}
