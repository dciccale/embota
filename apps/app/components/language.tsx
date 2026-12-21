"use client";

import { enUS } from "@clerk/localizations/en-US";
import { esES } from "@clerk/localizations/es-ES";
import { ClerkProvider } from "@clerk/nextjs";
import { LanguageMenu } from "@embota/ui/components/language-menu";
import type { Language } from "@embota/ui/lib/language";
import { createContext, type ReactNode, useContext, useState } from "react";
import { translate } from "./messages";

const translations = { en: translate("en"), es: translate("es") };
const LanguageContext = createContext<Language>("en");
const ChangeLanguage = createContext<(lang: Language) => void>(() => {});

export function useLanguage() {
  return translations[useContext(LanguageContext)];
}

export function LanguageProvider({
  initial,
  children,
}: {
  initial: Language;
  children: ReactNode;
}) {
  const [lang, setLang] = useState(initial);
  return (
    <LanguageContext value={lang}>
      <ChangeLanguage value={setLang}>
        <ClerkProvider
          localization={lang === "es" ? esES : enUS}
          signInUrl="/app/sign-in"
          signUpUrl="/app/sign-up"
          signInFallbackRedirectUrl="/app"
          signUpFallbackRedirectUrl="/app"
          afterSignOutUrl={process.env.NEXT_PUBLIC_MARKETING_URL || "/"}
        >
          {children}
        </ClerkProvider>
      </ChangeLanguage>
    </LanguageContext>
  );
}

export function LanguageSwitcher() {
  const { lang } = useLanguage();
  const setLang = useContext(ChangeLanguage);
  return (
    <LanguageMenu
      lang={lang}
      onSelect={(next) => {
        document.documentElement.lang = next;
        setLang(next);
      }}
    />
  );
}
