"use client";
import { useClerk, useUser } from "@clerk/nextjs";
import { api } from "@embota/backend/api";
import { AccountMenu } from "@embota/ui/components/account-menu";
import { useConvexAuth, useQuery } from "convex/react";
import {
  ArrowLeft,
  Check,
  ChevronsUpDown,
  LockKeyhole,
  Plus,
  Settings,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useId, useRef, useState } from "react";
import { websiteHome } from "@/auth-navigation";
import { LanguageSwitcher, useLanguage } from "./language";
import {
  type Library,
  useLibraries,
  useLibrary,
  useLibraryName,
} from "./library";
import { WorldSwitch } from "./world";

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

// The library of the open page. A book knows its own library.
function useCurrentLibrary() {
  const { slug, bookId } = useParams<{ slug?: string; bookId?: string }>();
  const { isAuthenticated } = useConvexAuth();
  const opened = useLibrary();
  const story = useQuery(
    api.books.get,
    isAuthenticated && bookId ? { bookId } : "skip",
  );
  const last = useQuery(
    api.workspaces.current,
    isAuthenticated && !slug && !bookId ? {} : "skip",
  );
  const current = slug ? opened : bookId ? story?.library : last;
  // Keep the previous name until the next page knows its library.
  const [shown, setShown] = useState<Library>();
  if (current && current !== shown) setShown(current);
  return current ?? shown;
}

function LibrarySwitcher({
  current,
  settings,
}: {
  current?: Library;
  settings: boolean;
}) {
  const { t } = useLanguage();
  const { results, status, loadMore } = useLibraries();
  const nameOf = useLibraryName();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const close = () => menu.current?.hidePopover();
  return (
    <>
      <button
        type="button"
        className="workspace-link"
        popoverTarget={id}
        title={t("Switch library")}
      >
        {current?.personal ? <LockKeyhole size={16} /> : <Users size={16} />}
        <span>{current ? nameOf(current) : t("Libraries")}</span>
        <ChevronsUpDown size={14} aria-hidden="true" />
      </button>
      <div id={id} ref={menu} popover="auto" className="library-menu">
        <nav aria-label={t("Switch library")}>
          {results.map((item) => {
            const { slug, personal, role, workspaceId } = item;
            const selected = slug === current?.slug;
            return (
              <Link
                className="workspace-option"
                key={workspaceId}
                aria-current={selected || undefined}
                // Stay in settings when comparing shared libraries.
                href={
                  `/library/${slug}` +
                  (settings && !personal ? "/settings" : "")
                }
                onClick={close}
              >
                {personal ? <LockKeyhole size={18} /> : <Users size={18} />}
                <span>
                  {nameOf(item)}
                  <small>{personal ? t("Only you") : t(role)}</small>
                </span>
                {selected && <Check size={18} aria-hidden="true" />}
              </Link>
            );
          })}
          {status === "CanLoadMore" && (
            <button type="button" onClick={() => loadMore(20)}>
              {t("Show more")}
            </button>
          )}
        </nav>
        <div>
          {current && !current.personal && (
            <Link
              className="workspace-option"
              href={`/library/${current.slug}/settings`}
              onClick={close}
            >
              <Settings size={18} />
              {t("People and settings")}
            </Link>
          )}
          <Link
            className="workspace-option"
            href="/new-library"
            onClick={close}
          >
            <Plus size={18} />
            {t("New shared library")}
          </Link>
        </div>
      </div>
    </>
  );
}

export function StudioHeader() {
  const { t } = useLanguage();
  const current = useCurrentLibrary();
  const home = current ? `/library/${current.slug}` : "/";
  const pathname = usePathname();
  const settings = pathname.endsWith("/settings");
  return (
    <header>
      <div className="home-links">
        <Link className="brand" href={home}>
          <Image
            unoptimized
            src="/app/embota.svg"
            alt=""
            width={49}
            height={44}
          />
          embota
        </Link>
        {/* A new book stays a new book, and every other page goes to the library. */}
        <WorldSwitch to={pathname.endsWith("/new") ? pathname : home} />
      </div>
      <div className="row">
        {current && pathname !== home && !settings && (
          <Link
            className="library-link"
            href={home}
            title={t("Back to library")}
          >
            <ArrowLeft size={18} /> {t("Back to library")}
          </Link>
        )}
        <LibrarySwitcher current={current} settings={settings} />
        <LanguageSwitcher />
        <div className="studio-profile">
          <StudioAccount />
        </div>
      </div>
    </header>
  );
}
