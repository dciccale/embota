import { LanguageMenu } from "@embota/ui/components/language-menu";
import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { copy, type Locale } from "./copy";
import { SiteAccount } from "./site-account";

export function ArrowLink({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <a className="arrow-link" href={href}>
      {children}
      <ArrowUpRight aria-hidden />
    </a>
  );
}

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
  links = { en: copy.en[page], es: copy.es[page] },
}: {
  lang: Locale;
  page?: "home" | "pricing" | "privacy" | "terms";
  links?: Record<Locale, string>;
}) {
  return <LanguageMenu lang={lang} links={links} />;
}

export function Account({
  lang,
  children,
}: {
  lang: Locale;
  children?: ReactNode;
}) {
  const { myBooks, menu, signIn, signUp } = copy[lang];
  return (
    <SiteAccount lang={lang} labels={{ myBooks, menu, signIn, signUp }}>
      {children}
    </SiteAccount>
  );
}
