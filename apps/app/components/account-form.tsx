"use client";

import { SignIn, SignUp, useUser } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { studioDestination } from "@/auth-navigation";
import { useLanguage } from "@/components/language";
import { ClerkReady, SignInLoading } from "./clerk-ready";
import { OpeningBook } from "./opening-book";

type Mode = "sign-in" | "sign-up";

function Session({ mode }: { mode: Mode }) {
  const { t } = useLanguage();
  const { isLoaded, isSignedIn } = useUser();
  const redirect = useSearchParams().get("redirect_url");
  useEffect(() => {
    if (isSignedIn) {
      // The public URL already includes the Studio's /app base path.
      window.location.replace(
        studioDestination(redirect, window.location.origin),
      );
    }
  }, [isSignedIn, redirect]);
  const loading = <SignInLoading />;
  if (!isLoaded) return loading;
  if (isSignedIn) return <OpeningBook>{t("Opening the Studio…")}</OpeningBook>;
  return mode === "sign-in" ? (
    <SignIn
      path="/app/sign-in"
      routing="path"
      fallback={loading}
      fallbackRedirectUrl="/app"
      signUpFallbackRedirectUrl="/app"
    />
  ) : (
    <SignUp
      path="/app/sign-up"
      routing="path"
      fallback={loading}
      fallbackRedirectUrl="/app"
      signInFallbackRedirectUrl="/app"
    />
  );
}

export function AccountForm({ mode }: { mode: Mode }) {
  return (
    <ClerkReady>
      <Suspense fallback={<SignInLoading />}>
        <Session mode={mode} />
      </Suspense>
    </ClerkReady>
  );
}

export function SecureConnectionNotice() {
  const { t } = useLanguage();
  return (
    <section className="card stack active-account" role="alert">
      <h2>{t("Sign-in needs a secure connection")}</h2>
      <p>
        {t(
          "Your browser can’t save sign-in cookies at this HTTP address. On your phone, open the Studio’s HTTPS preview link.",
        )}
      </p>
      <p>{t("On the computer running the Studio, use localhost.")}</p>
    </section>
  );
}
