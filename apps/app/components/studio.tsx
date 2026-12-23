"use client";
import { useClerk, useUser } from "@clerk/nextjs";
import { api } from "@embota/backend/api";
import { copyKey, type Size } from "@embota/backend/artwork";
import type { Doc } from "@embota/backend/dataModel";
import { AccountMenu } from "@embota/ui/components/account-menu";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { BookOpen, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { websiteHome } from "@/auth-navigation";
import { LanguageSwitcher, useLanguage } from "@/components/language";
import { ClerkReady } from "./clerk-ready";
import { ConfirmationProvider, useConfirmation } from "./confirmation";
import { OpeningBook } from "./opening-book";
export type Story = NonNullable<FunctionReturnType<typeof api.books.get>>;
export function useUnsavedChanges(dirty: boolean) {
  const { t } = useLanguage();
  const ask = useConfirmation();
  useEffect(() => {
    if (!dirty) return;
    let leaving = false;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    const leave = async (e: MouseEvent) => {
      if (
        leaving ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey ||
        !(e.target instanceof Element)
      )
        return;
      const link = e.target.closest<HTMLAnchorElement>("a[href]");
      // Full page navigation already triggers the browser's beforeunload warning.
      if (
        !link ||
        link.hasAttribute("target") ||
        link.hasAttribute("download") ||
        link.relList.contains("external")
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      const discard = await ask({
        title: t("Leave this book?"),
        description: t("You’ll lose any changes that haven’t been saved."),
        cancel: t("Keep editing"),
        accept: t("Discard and leave"),
        tone: "danger",
      });
      if (!discard || !link.isConnected) return;
      leaving = true;
      link.click();
      leaving = false;
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty, ask, t]);
}

function StudioAccount() {
  const { lang } = useLanguage();
  const { user } = useUser();
  const { openUserProfile, signOut } = useClerk();
  if (!user) return null;
  const website = websiteHome(lang);
  return (
    <AccountMenu
      from="studio"
      website={website}
      lang={lang}
      user={user}
      onProfile={() => openUserProfile()}
      onSignOut={() => void signOut({ redirectUrl: website })}
    />
  );
}

export function Studio({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { t } = useLanguage();
  const loading = fallback ?? (
    <OpeningBook>{t("Opening the Studio…")}</OpeningBook>
  );
  const auth = useConvexAuth();
  const active = useQuery(
    api.workspaces.current,
    auth.isAuthenticated ? {} : "skip",
  );
  return (
    <>
      <header>
        <Link className="brand" href="/">
          <Image
            unoptimized
            src="/app/embota.svg"
            alt=""
            width={49}
            height={44}
          />
          embota
        </Link>
        <div className="row">
          <Link className="library-link" href="/">
            <BookOpen size={18} /> {t("Library")}
          </Link>
          <Link
            className="workspace-link"
            href="/workspaces"
            title={t("Switch or manage workspaces")}
          >
            <Users size={16} />
            <span>
              {active?.personal
                ? t("Personal library")
                : (active?.name ?? t("Workspaces"))}
            </span>
          </Link>
          <LanguageSwitcher />
          <div className="studio-profile">
            <StudioAccount />
          </div>
        </div>
      </header>
      <main>
        <ClerkReady fallback={loading}>
          {auth.isLoading || (auth.isAuthenticated && !active) ? (
            loading
          ) : auth.isAuthenticated ? (
            <ConfirmationProvider key={active?.workspaceId}>
              <div>{children}</div>
            </ConfirmationProvider>
          ) : (
            <p>
              {t("Sign in to open your library.")}{" "}
              <a href="/app/sign-in">{t("Sign in ↗")}</a>
            </p>
          )}
        </ClerkReady>
      </main>
    </>
  );
}
export function useTask() {
  const { t, label } = useLanguage();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<unknown>) => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof ConvexError && typeof e.data === "string"
          ? label(e.data)
          : e instanceof Error
            ? e.message
            : t("Please try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  return {
    run,
    busy,
    notice: error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : busy ? (
      <p role="status">{t("Saving…")}</p>
    ) : null,
  };
}
export type Asset = { url: string; fallback?: string };
export function useAssets(
  bookId: Doc<"books">["_id"],
  keys: (string | undefined)[],
) {
  const sign = useAction(api.assets.sign);
  const [urls, set] = useState<Record<string, string>>({});
  const list = keys
    .filter((key) => key !== undefined)
    .flatMap((key) =>
      key.endsWith(".pdf")
        ? key
        : [key, copyKey(key, "small"), copyKey(key, "view")],
    )
    .join("|");
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    if (!list) return;
    async function refresh() {
      const keys = list.split("|");
      // Links work for at least 30 minutes.
      let next = 25 * 60_000;
      try {
        const result = await Promise.all(
          Array.from({ length: Math.ceil(keys.length / 64) }, (_, i) =>
            sign({ bookId, keys: keys.slice(i * 64, (i + 1) * 64) }),
          ),
        );
        if (alive) set(Object.assign({}, ...result));
      } catch {
        // Keep the current links and try again soon.
        next = 30_000;
      }
      if (alive) timer = setTimeout(refresh, next);
    }
    refresh();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [sign, bookId, list]);
  return (key: string | undefined, size: Size = "view"): Asset | undefined => {
    const original = key && urls[key];
    if (!original) return;
    return { url: urls[copyKey(key, size)] ?? original, fallback: original };
  };
}
export function Art({
  image,
  alt,
  loading = "lazy",
}: {
  image?: Asset;
  alt: string;
  loading?: "eager" | "lazy";
}) {
  const [missing, setMissing] = useState<string>();
  // Signed media must be fetched directly. Proxy optimization would outlive the signature.
  return image ? (
    // biome-ignore lint/performance/noImgElement: URLs expire and must not enter the optimizer cache.
    <img
      src={missing === image.url ? image.fallback : image.url}
      alt={alt}
      loading={loading}
      onError={() => setMissing(image.url)}
    />
  ) : (
    <div className="placeholder">
      <BookOpen size={32} />
      {alt}
    </div>
  );
}
