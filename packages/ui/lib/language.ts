export const languageCookie = "embota-language";
export const languages = ["en", "es"] as const;
export type Language = (typeof languages)[number];

export function readLanguage(value: string | undefined): Language {
  return value === "es" ? "es" : "en";
}

export function rememberLanguage(language: Language) {
  // biome-ignore lint/suspicious/noDocumentCookie: Both Next.js zones read this preference on the same origin.
  document.cookie = `${languageCookie}=${language}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
