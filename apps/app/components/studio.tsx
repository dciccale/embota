"use client";
import { UserButton } from "@clerk/nextjs";
import { api } from "@embota/backend/api";
import type { Doc } from "@embota/backend/dataModel";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { BookOpen, Users } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
export type Story = NonNullable<FunctionReturnType<typeof api.books.get>>;
export const money = (n: number) => "$" + (n / 1000000).toFixed(3);
export const label = (s: string) => s.replaceAll("_", " ");
export function Studio({ children }: { children: ReactNode }) {
  const auth = useConvexAuth();
  const active = useQuery(
    api.workspaces.current,
    auth.isAuthenticated ? {} : "skip",
  );
  return (
    <>
      <header>
        <Link className="brand" href="/">
          <BookOpen />
          embota
        </Link>
        <div className="row">
          <Link href="/">Books</Link>
          {active && (
            <Link
              className="workspace-link"
              href="/workspaces"
              title="Switch or manage workspaces"
            >
              <Users size={16} />
              <span>{active.name}</span>
            </Link>
          )}
          <UserButton />
        </div>
      </header>
      <main>
        {auth.isLoading || (auth.isAuthenticated && !active) ? (
          <p>Opening your library…</p>
        ) : auth.isAuthenticated ? (
          <div key={active?.workspaceId}>{children}</div>
        ) : (
          <p>
            Sign in to open your library. <a href="/app/sign-in">Sign in ↗</a>
          </p>
        )}
      </main>
    </>
  );
}
export function useTask() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<unknown>) => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof ConvexError && typeof e.data === "string"
          ? e.data
          : e instanceof Error
            ? e.message
            : "Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };
  return {
    run,
    busy,
    notice: error ? (
      <p className="error" role="alert">
        {error}
      </p>
    ) : busy ? (
      <p role="status">Saving…</p>
    ) : null,
  };
}
export function useAssets(
  bookId: Doc<"books">["_id"],
  keys: (string | undefined)[],
) {
  const sign = useAction(api.assets.sign);
  const [urls, set] = useState<Record<string, string>>({});
  const list = keys.filter(Boolean).join("|");
  useEffect(() => {
    let alive = true;
    if (!list) return;
    function refresh() {
      const keys = list.split("|");
      Promise.all(
        Array.from({ length: Math.ceil(keys.length / 64) }, (_, i) =>
          sign({ bookId, keys: keys.slice(i * 64, (i + 1) * 64) }),
        ),
      )
        .then((result) => {
          if (alive) set(Object.assign({}, ...result));
        })
        .catch(() => {
          if (alive) set({});
        });
    }
    refresh();
    const timer = setInterval(refresh, 480000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [sign, bookId, list]);
  return urls;
}
export function Art({ url, alt }: { url?: string; alt: string }) {
  // Signed media must be fetched directly. Proxy optimization would outlive the signature.
  return url ? (
    // biome-ignore lint/performance/noImgElement: URLs expire and must not enter the optimizer cache.
    <img src={url} alt={alt} />
  ) : (
    <div className="placeholder">
      <BookOpen size={32} />
      {alt}
    </div>
  );
}
