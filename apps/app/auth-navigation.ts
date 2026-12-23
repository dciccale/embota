import type { Language } from "@embota/ui/lib/language";

export function websiteHome(
  lang: Language,
  base = process.env.NEXT_PUBLIC_MARKETING_URL || "",
) {
  return base.replace(/\/$/, "") + (lang === "es" ? "/es" : "/");
}

// Both Clerk's client callback and the server redirect use public /app paths.
export function studioDestination(redirect: string | null, origin: string) {
  if (!redirect) return "/app";
  try {
    const url = new URL(redirect, origin);
    if (
      url.origin === origin &&
      /^\/app(?:\/(?:mini|invitations|new-library|sample|books\/[\w-]+|library\/[\w-]+(?:\/(?:new|settings))?))?\/?$/.test(
        url.pathname,
      )
    ) {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    // An invalid return link should still open the library.
  }
  return "/app";
}

export function recoveryUrl(href: string) {
  const url = new URL(href);
  // Never replay an in-progress verification or OAuth callback.
  if (
    url.searchParams.has("clerk_recovery") ||
    url.searchParams.has("code") ||
    url.searchParams.has("state") ||
    /^\/app\/sign-(in|up)\/.+/.test(url.pathname)
  ) {
    return null;
  }
  url.searchParams.set("clerk_recovery", "1");
  return url.href;
}
