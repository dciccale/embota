import { SignUp } from "@clerk/nextjs";
import { BookOpen } from "lucide-react";
import { LanguageSwitcher } from "@/components/language";
export default function Page() {
  return (
    <main className="account">
      <a className="brand" href="/">
        <BookOpen />
        embota
      </a>
      <LanguageSwitcher />
      <SignUp
        path="/app/sign-up"
        routing="path"
        fallbackRedirectUrl="/app"
        signInFallbackRedirectUrl="/app"
      />
    </main>
  );
}
