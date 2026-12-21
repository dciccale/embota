"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, Languages } from "lucide-react";
import { useEffect } from "react";
import {
  type Language,
  languageCookie,
  languages,
  rememberLanguage,
} from "../lib/language";

const names = { en: "English", es: "Español" };
type Props = { lang: Language } & (
  | { links: Record<Language, string> }
  | { onSelect: (language: Language) => void }
);

export function LanguageMenu(props: Props) {
  const { lang } = props;
  const label = lang === "es" ? "Idioma" : "Language";
  const website = "links" in props;
  useEffect(() => {
    // A first visit may start on a localized link without a menu selection.
    if (
      website &&
      !document.cookie
        .split("; ")
        .some((entry) => entry.startsWith(`${languageCookie}=`))
    ) {
      rememberLanguage(lang);
    }
  }, [lang, website]);
  return (
    <Menu.Root>
      <Menu.Trigger
        className="language-trigger"
        title={label}
        aria-label={`${label} · ${names[lang]}`}
      >
        <Languages size={20} aria-hidden />
        <ChevronDown size={14} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="language-menu"
          align="end"
          sideOffset={6}
          collisionPadding={10}
          aria-label={label}
        >
          {languages.map((language) => {
            const selected = language === lang;
            const content = (
              <>
                {names[language]}
                {selected && <Check size={16} aria-hidden />}
              </>
            );
            return (
              <Menu.Item
                key={language}
                lang={language}
                aria-current={selected || undefined}
                asChild={website}
                onSelect={() => {
                  rememberLanguage(language);
                  if ("onSelect" in props) props.onSelect(language);
                }}
              >
                {"links" in props ? (
                  <a href={props.links[language]} hrefLang={language}>
                    {content}
                  </a>
                ) : (
                  content
                )}
              </Menu.Item>
            );
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
