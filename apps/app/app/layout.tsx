import { languageCookie, readLanguage } from "@embota/ui/lib/language";
import { cookies } from "next/headers";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { LanguageProvider } from "@/components/language";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/nunito";
import "@embota/ui/book.css";
import "@embota/ui/book-reader.css";
import "./studio.css";
import "./atelier.css";
import "./review.css";
import "@/components/science/science.css";
import "@/components/science/theme.css";
export const metadata = {
  title: "Embota · Book Studio",
  description: "Your picture books and illustrations",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const lang = readLanguage((await cookies()).get(languageCookie)?.value);
  return (
    <html lang={lang}>
      <body>
        <LanguageProvider initial={lang}>
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
