"use client";
import { UserButton, useUser } from "@clerk/nextjs";
import { api } from "@embota/backend/api";
import { useConvexAuth, useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BookOpen } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTask } from "@/components/studio";

const key = "embota.pendingInvitation";
function Join({ token }: { token: string }) {
  const inspect = useMutation(api.invitations.preview);
  const accept = useMutation(api.invitations.accept);
  const [info, setInfo] =
    useState<FunctionReturnType<typeof api.invitations.preview>>();
  const { user } = useUser();
  const router = useRouter();
  const task = useTask();
  useEffect(() => {
    let active = true;
    inspect({ token })
      .then((value) => {
        if (active) setInfo(value);
      })
      .catch(() => {
        if (active) setInfo(null);
      });
    return () => {
      active = false;
    };
  }, [inspect, token]);
  if (info === undefined) return <p>Checking your invitation…</p>;
  if (!info)
    return (
      <p role="alert">
        This link is no longer available. Ask the person who invited you for a
        new one.
      </p>
    );
  return (
    <>
      <h1>Join {info.name}</h1>
      <p>
        You’ll join as {info.role === "admin" ? "an admin" : "a member"}. You
        can edit shared books. Your personal library stays private.
      </p>
      <div className="person">
        <UserButton />
        <span>{user?.primaryEmailAddress?.emailAddress}</span>
      </div>
      <small>
        Use the address that received this invitation. You can switch accounts
        from your profile above.
      </small>
      {task.notice}
      <button
        type="button"
        className="primary"
        disabled={task.busy}
        onClick={() =>
          task.run(async () => {
            await accept({ token });
            sessionStorage.removeItem(key);
            router.replace("/");
          })
        }
      >
        Join workspace
      </button>
    </>
  );
}
export default function Invitation() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [token, setToken] = useState<string>();
  useEffect(() => {
    const fragment = location.hash.slice(1);
    if (fragment) {
      history.replaceState(history.state, "", location.pathname);
      sessionStorage.removeItem(key);
      if (/^[A-Za-z0-9_-]{43}$/.test(fragment))
        sessionStorage.setItem(key, fragment);
    }
    setToken(sessionStorage.getItem(key) ?? "");
  }, []);
  return (
    <main className="invitation-page stack">
      <Link href="/" className="brand">
        <BookOpen />
        embota
      </Link>
      <section className="card stack">
        <span className="kicker">Workspace invitation</span>
        {token === undefined || isLoading ? (
          <p>Opening invitation…</p>
        ) : !token ? (
          <p>Open the complete invitation link you received.</p>
        ) : isAuthenticated ? (
          <Join token={token} />
        ) : (
          <>
            <h1>Write together</h1>
            <p>
              Sign in or create an account with the email address that received
              the invitation. You’ll review the workspace before joining.
            </p>
            <a
              className="button primary"
              href="/app/sign-in?redirect_url=%2Fapp%2Finvitations"
            >
              Sign in
            </a>
            <a
              className="button"
              href="/app/sign-up?redirect_url=%2Fapp%2Finvitations"
            >
              Create an account
            </a>
          </>
        )}
        <Link
          href="/"
          className="quiet"
          onClick={() => sessionStorage.removeItem(key)}
        >
          Cancel and return to Embota
        </Link>
      </section>
    </main>
  );
}
