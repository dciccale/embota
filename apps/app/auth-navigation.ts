import type { Language } from "@embota/ui/lib/language";

export function websiteHome(
  lang: Language,
  base = process.env.NEXT_PUBLIC_MARKETING_URL || "",
) {
  return base.replace(/\/$/, "") + (lang === "es" ? "/es" : "/");
}
