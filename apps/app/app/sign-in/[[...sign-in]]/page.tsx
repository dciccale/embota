import { SignIn } from "@clerk/nextjs";
import { BookOpen } from "lucide-react";
export default function Page() {
  return (
    <main className="account">
      <a className="brand" href="/">
        <BookOpen />
        embota
      </a>
      <SignIn
        path="/app/sign-in"
        routing="path"
        fallbackRedirectUrl="/app"
        signUpFallbackRedirectUrl="/app"
      />
    </main>
  );
}
