import { Globe2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { copy, type Locale } from "./copy";

export function Brand({ lang }: { lang: Locale }) {
  return (
    <Link className="brand" href={copy[lang].home}>
      <Image src="/embota.svg" alt="" width={54} height={48} unoptimized />
      embota
    </Link>
  );
}

export function Language({
  lang,
  page = "home",
}: {
  lang: Locale;
  page?: "home" | "story" | "pricing";
}) {
  return (
    <nav className="language" aria-label={copy[lang].language}>
      <Globe2 size={17} aria-hidden />
      {(["en", "es"] as const).map((locale) =>
        locale === lang ? (
          <span key={locale} aria-current="true">
            {locale.toUpperCase()}
          </span>
        ) : (
          <a
            key={locale}
            href={copy[locale][page]}
            hrefLang={locale}
            lang={locale}
            aria-label={locale === "es" ? "Español" : "English"}
          >
            {locale.toUpperCase()}
          </a>
        ),
      )}
    </nav>
  );
}
