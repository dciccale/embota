"use client";

import { useAuth } from "@clerk/nextjs";
import { api } from "@embota/backend/api";
import { ConvexReactClient, useConvexAuth, useMutation } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type ReactNode, useEffect, useState } from "react";
import { useLanguage } from "@/components/language";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!convexUrl) {
  // Fallback to avoid non-null assertion; this will throw early during render in dev
  throw new Error("NEXT_PUBLIC_CONVEX_URL is not set");
}
const convex = new ConvexReactClient(convexUrl);

function PersonalWorkspace({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const { isAuthenticated } = useConvexAuth();
  const ensure = useMutation(api.workspaces.ensure);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!isAuthenticated || failed) return;
    let active = true;
    ensure({}).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [ensure, isAuthenticated, failed]);
  if (isAuthenticated && failed)
    return (
      <main>
        <p role="alert">{t("We couldn't open your library.")}</p>
        <button type="button" onClick={() => setFailed(false)}>
          {t("Try again")}
        </button>
      </main>
    );
  return children;
}

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <PersonalWorkspace key={userId ?? "guest"}>{children}</PersonalWorkspace>
    </ConvexProviderWithClerk>
  );
}
