import { SignUp } from "@clerk/nextjs";
import { BookOpen } from "lucide-react";
export default function Page() {
  return (
    <main className="account">
      <a className="brand" href="/">
        <BookOpen />
        embota
      </a>
      <SignUp
        path="/app/sign-up"
        routing="path"
        fallbackRedirectUrl="/app"
        signInFallbackRedirectUrl="/app"
      />
    </main>
  );
}
