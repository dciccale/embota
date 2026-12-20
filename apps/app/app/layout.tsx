import { ClerkProvider } from "@clerk/nextjs";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/nunito";
import "@embota/ui/book.css";
import "./studio.css";
import "./atelier.css";
import "./review.css";
export const metadata = {
  title: "Embota · Book Studio",
  description: "Your picture books and illustrations",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider
      signInUrl="/app/sign-in"
      signUpUrl="/app/sign-up"
      signInFallbackRedirectUrl="/app"
      signUpFallbackRedirectUrl="/app"
      afterSignOutUrl={process.env.NEXT_PUBLIC_MARKETING_URL || "/"}
    >
      <html lang="en">
        <body>
          <ConvexClientProvider>{children}</ConvexClientProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
