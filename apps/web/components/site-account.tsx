"use client";

import { esES } from "@clerk/localizations/es-ES";
import {
  ClerkFailed,
  ClerkLoaded,
  ClerkLoading,
  ClerkProvider,
  useClerk,
  useSession,
} from "@clerk/nextjs";
import { api } from "@embota/backend/api";
import { AccountMenu } from "@embota/ui/components/account-menu";
import { type ReactNode, useEffect, useState } from "react";
import type { Locale } from "./copy";
import { MobileMenu } from "./menu";

type Props = {
  lang: Locale;
  labels: { myBooks: string; menu: string; signIn: string; signUp: string };
  children?: ReactNode;
};

function LibraryLink({ labels }: Props) {
  return (
    <a className="button dark" href="/app">
      {labels.myBooks}
    </a>
  );
}

function GuestActions(props: Props) {
  const { labels, children } = props;
  if (!children) return <LibraryLink {...props} />;
  return (
    <>
      <a className="sign-in" href="/app/sign-in">
        {labels.signIn}
      </a>
      <a className="button dark" href="/app/sign-up">
        {labels.signUp}
      </a>
      <MobileMenu label={labels.menu}>
        {children}
        <a href="/app/sign-in">{labels.signIn}</a>
      </MobileMenu>
    </>
  );
}

function SignedInActions({
  session,
  ...props
}: Props & {
  session: NonNullable<ReturnType<typeof useSession>["session"]>;
}) {
  const { lang, labels, children } = props;
  const { openUserProfile, signOut } = useClerk();
  const [workspace, setWorkspace] = useState<string>();
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!url) return;
    let active = true;
    async function readWorkspace(endpoint: string) {
      const token = await session.getToken({ template: "convex" });
      if (!token || !active) return;
      const { ConvexHttpClient } = await import("convex/browser");
      const client = new ConvexHttpClient(endpoint);
      client.setAuth(token);
      const current = await client.query(api.workspaces.current, {});
      if (active && current) {
        setWorkspace(
          current.personal && lang === "es"
            ? "Biblioteca personal"
            : current.name,
        );
      }
    }
    // A missing workspace must not block access to the Studio or account.
    readWorkspace(url).catch(() => {
      if (active) setWorkspace(undefined);
    });
    return () => {
      active = false;
    };
  }, [session, lang]);

  return (
    <>
      <LibraryLink {...props} />
      <AccountMenu
        from="website"
        lang={lang}
        user={session.user}
        workspace={workspace}
        onProfile={() => openUserProfile()}
        onSignOut={() =>
          void signOut({ redirectUrl: lang === "es" ? "/es" : "/" })
        }
      />
      {children && (
        <MobileMenu label={labels.menu}>
          {children}
          <a href="/app">{labels.myBooks}</a>
        </MobileMenu>
      )}
    </>
  );
}

function LoadingActions(props: Props) {
  const { labels, children } = props;
  return (
    <>
      <span className="auth-slot" data-auth-only="out">
        <GuestActions {...props} />
      </span>
      <span className="auth-slot" data-auth-only="in">
        <LibraryLink {...props} />
        <span className="account-placeholder" aria-hidden="true">
          <span className="account-avatar" />
        </span>
        {children && (
          <MobileMenu label={labels.menu}>
            {children}
            <a href="/app">{labels.myBooks}</a>
          </MobileMenu>
        )}
      </span>
    </>
  );
}

function SessionActions(props: Props) {
  const { session } = useSession();
  useEffect(() => {
    document.documentElement.dataset.auth = session ? "in" : "out";
  }, [session]);
  return session ? (
    <SignedInActions {...props} key={session.id} session={session} />
  ) : (
    <GuestActions {...props} />
  );
}

export function SiteAccount(props: Props) {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!key) return <GuestActions {...props} />;
  return (
    <ClerkProvider
      publishableKey={key}
      localization={props.lang === "es" ? esES : undefined}
      signInUrl="/app/sign-in"
      signUpUrl="/app/sign-up"
      signInFallbackRedirectUrl="/app"
      signUpFallbackRedirectUrl="/app"
    >
      <ClerkLoading>
        <LoadingActions {...props} />
      </ClerkLoading>
      <ClerkFailed>
        <GuestActions {...props} />
      </ClerkFailed>
      <ClerkLoaded>
        <SessionActions {...props} />
      </ClerkLoaded>
    </ClerkProvider>
  );
}
