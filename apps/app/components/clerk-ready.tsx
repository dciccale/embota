"use client";

import { ClerkFailed, ClerkLoaded, ClerkLoading } from "@clerk/nextjs";
import { type ReactNode, useEffect, useState } from "react";
import { recoveryUrl } from "@/auth-navigation";
import { useLanguage } from "@/components/language";
import { OpeningBook } from "./opening-book";

function SignInFailed() {
  const { t } = useLanguage();
  return (
    <section className="card stack active-account">
      <p role="alert">
        {t("Sign-in couldn’t load. Check your connection and try again.")}
      </p>
      <button type="button" onClick={() => window.location.reload()}>
        {t("Try again")}
      </button>
    </section>
  );
}

export function SignInLoading({ children }: { children?: ReactNode }) {
  const { t } = useLanguage();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const retry = recoveryUrl(window.location.href);
      if (retry) window.location.replace(retry);
      else setTimedOut(true);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, []);
  if (timedOut) return <SignInFailed />;
  return children ?? <OpeningBook>{t("Loading sign-in…")}</OpeningBook>;
}

export function ClerkReady({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return (
    <>
      <ClerkLoading>
        <SignInLoading>{fallback}</SignInLoading>
      </ClerkLoading>
      <ClerkFailed>
        <SignInFailed />
      </ClerkFailed>
      <ClerkLoaded>{children}</ClerkLoaded>
    </>
  );
}
