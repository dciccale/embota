import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { LibrariesProvider } from "@/components/library";
import { StudioHeader } from "@/components/studio-header";
import { WorldProvider } from "@/components/world";
import { readWorld, worldCookie } from "@/components/world-cookie";

// Stays in place while pages change, so a switch only reloads the books.
export default async function StudioLayout({
  children,
}: {
  children: ReactNode;
}) {
  const world = readWorld((await cookies()).get(worldCookie)?.value);
  return (
    <WorldProvider initial={world}>
      <LibrariesProvider>
        <StudioHeader />
        {children}
      </LibrariesProvider>
    </WorldProvider>
  );
}
