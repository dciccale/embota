import type { ReactNode } from "react";
import { LibrariesProvider } from "@/components/library";
import { StudioHeader } from "@/components/studio-header";

// Stays in place while pages change, so a switch only reloads the books.
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <LibrariesProvider>
      <StudioHeader />
      {children}
    </LibrariesProvider>
  );
}
