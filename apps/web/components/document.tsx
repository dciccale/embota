import { createHash } from "node:crypto";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/nunito";
import "@embota/ui/book.css";
import "@embota/ui/book-reader.css";
import "@/app/site.css";
import type { ReactNode } from "react";
import type { Locale } from "./copy";
import { WorldProvider } from "./world";

// Runs before first paint so the chosen world never flashes.
const worldScript =
  'try{var q=new URLSearchParams(location.search).get("world"),c=document.cookie.match(/(?:^|; )embota-world=(stories|science)(?:;|$)/),w=q==="science"||q==="stories"?q:c?c[1]:document.documentElement.dataset.world||"stories";if(q==="science"||q==="stories")document.cookie="embota-world="+q+"; Path=/; Max-Age=31536000; SameSite=Lax";document.documentElement.dataset.world=w}catch{}';

// Reads Clerk's non-HttpOnly client timestamp cookie before first paint so the
// static header renders the matching guest or signed-in actions with no flash.
function authScript(publishableKey: string | undefined) {
  const suffix = publishableKey
    ? createHash("sha1").update(publishableKey).digest("base64url").slice(0, 8)
    : "";
  const read = suffix
    ? `var s=document.cookie.match(/(?:^|; )__client_uat_${suffix}=([^;]*)/),u=s?s[1]:(document.cookie.match(/(?:^|; )__client_uat=([^;]*)/)||[])[1];`
    : `var u=(document.cookie.match(/(?:^|; )__client_uat=([^;]*)/)||[])[1];`;
  return `try{${read}document.documentElement.dataset.auth=/^[1-9]\\d*$/.test(u||"")?"in":"out"}catch{}`;
}

export function Document({
  lang,
  children,
}: {
  lang: Locale;
  children: ReactNode;
}) {
  const bootScript = `${worldScript};${authScript(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)}`;
  return (
    <html lang={lang} suppressHydrationWarning>
      <body>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Static script prevents world theme and auth button flash before hydration.
          dangerouslySetInnerHTML={{ __html: bootScript }}
        />
        <WorldProvider>{children}</WorldProvider>
      </body>
    </html>
  );
}
