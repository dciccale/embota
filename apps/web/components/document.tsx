import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/nunito";
import "@embota/ui/book.css";
import "@embota/ui/book-reader.css";
import "@/app/site.css";
import type { ReactNode } from "react";
import type { Locale } from "./copy";
import { WorldProvider, worldScript } from "./world";

export function Document({
  lang,
  children,
}: {
  lang: Locale;
  children: ReactNode;
}) {
  return (
    <html lang={lang} suppressHydrationWarning>
      <body>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Static script prevents world theme flash before hydration.
          dangerouslySetInnerHTML={{ __html: worldScript }}
        />
        <WorldProvider>{children}</WorldProvider>
      </body>
    </html>
  );
}
