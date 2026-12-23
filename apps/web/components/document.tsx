import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/nunito";
import "@embota/ui/book.css";
import "@embota/ui/book-reader.css";
import "@/app/site.css";
import type { ReactNode } from "react";
import type { Locale } from "./copy";

export function Document({
  lang,
  children,
}: {
  lang: Locale;
  children: ReactNode;
}) {
  return (
    <html lang={lang}>
      <body>{children}</body>
    </html>
  );
}
