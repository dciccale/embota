"use client";
import { api } from "@embota/backend/api";
import { useConvexAuth, useQuery } from "convex/react";
import Image from "next/image";
import { websiteHome } from "@/auth-navigation";
import { LanguageSwitcher, useLanguage } from "@/components/language";
import { LibrariesProvider } from "@/components/library";
import { NewBook } from "@/components/new-book";
import { StudioHeader } from "@/components/studio-header";

export default function Mini() {
  const { lang } = useLanguage();
  const { isAuthenticated } = useConvexAuth();
  const current = useQuery(
    api.workspaces.current,
    isAuthenticated ? {} : "skip",
  );
  return (
    <>
      {isAuthenticated ? (
        <LibrariesProvider>
          <StudioHeader />
        </LibrariesProvider>
      ) : (
        <header>
          <a className="brand" href={websiteHome(lang)}>
            <Image
              src="/app/embota.svg"
              alt=""
              width={49}
              height={44}
              unoptimized
            />
            embota
          </a>
          <div className="row">
            <a href={lang === "es" ? "/es/precios" : "/pricing"}>
              {lang === "es" ? "Precios" : "Pricing"}
            </a>
            <LanguageSwitcher />
          </div>
        </header>
      )}
      <main>
        <NewBook library={current ?? undefined} initialMini />
      </main>
    </>
  );
}
