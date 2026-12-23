"use client";
import { api } from "@embota/backend/api";
import {
  type UsePaginatedQueryReturnType,
  useConvexAuth,
  useMutation,
  usePaginatedQuery,
  useQuery,
} from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { useLanguage } from "./language";
import { Studio } from "./studio";

export type Library = NonNullable<
  FunctionReturnType<typeof api.workspaces.get>
>;
type List = UsePaginatedQueryReturnType<typeof api.workspaces.list>;
const Libraries = createContext<List | null>(null);

// The studio layout keeps this list while pages change.
export function LibrariesProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const list = usePaginatedQuery(
    api.workspaces.list,
    isAuthenticated ? {} : "skip",
    { initialNumItems: 20 },
  );
  return <Libraries value={list}>{children}</Libraries>;
}

export function useLibraries() {
  const list = useContext(Libraries);
  if (!list) throw Error("Libraries require the studio layout.");
  return list;
}

// The library in the address. Undefined while it loads, null without access.
export function useLibrary(): Library | null | undefined {
  const { slug } = useParams<{ slug?: string }>();
  const { isAuthenticated } = useConvexAuth();
  const { results } = useLibraries();
  const found = useQuery(
    api.workspaces.get,
    isAuthenticated && slug ? { slug } : "skip",
  );
  // A listed library opens at once. The query confirms access.
  return found === undefined
    ? results.find((item) => item.slug === slug)
    : found;
}

export function useLibraryName() {
  const { t } = useLanguage();
  return ({ personal, name }: Library) =>
    personal ? t("Personal library") : name;
}

function OpenLibrary({
  children,
  fallback,
}: {
  children: (library: Library) => ReactNode;
  fallback: ReactNode;
}) {
  const { t } = useLanguage();
  const library = useLibrary();
  const router = useRouter();
  const remember = useMutation(api.workspaces.select);
  const [opened, setOpened] = useState(false);
  if (library && !opened) setOpened(true);
  // The person left, was removed or deleted the library on this page.
  const closed = opened && library === null;
  const workspaceId = library?.workspaceId;
  useEffect(() => {
    // Only used to open the same library next time.
    if (workspaceId) remember({ workspaceId }).catch(() => {});
  }, [remember, workspaceId]);
  useEffect(() => {
    if (closed) router.replace("/");
  }, [closed, router]);
  if (library === undefined || closed) return fallback;
  if (!library)
    return (
      <section className="library-settings card stack">
        <h1>{t("You can’t open this library")}</h1>
        <p>
          {t(
            "Check that you signed in with the invited account, or ask the owner for a new invitation.",
          )}
        </p>
        <Link className="button primary" href="/">
          {t("Go to my books")}
        </Link>
      </section>
    );
  return children(library);
}

export function LibraryPage({
  children,
  fallback,
}: {
  children: (library: Library) => ReactNode;
  fallback: ReactNode;
}) {
  const { slug } = useParams<{ slug: string }>();
  return (
    <Studio fallback={fallback}>
      <OpenLibrary key={slug} fallback={fallback}>
        {children}
      </OpenLibrary>
    </Studio>
  );
}

function Redirect({ to, fallback }: { to: string; fallback: ReactNode }) {
  const last = useQuery(api.workspaces.current, {});
  const router = useRouter();
  const slug = last?.slug;
  useEffect(() => {
    if (slug) router.replace(`/library/${slug}${to}`);
  }, [router, slug, to]);
  return fallback;
}

// Links without a library open the one used last.
export function LastLibrary({
  to = "",
  fallback,
}: {
  to?: "" | "/new";
  fallback: ReactNode;
}) {
  return (
    <Studio fallback={fallback}>
      <Redirect to={to} fallback={fallback} />
    </Studio>
  );
}
