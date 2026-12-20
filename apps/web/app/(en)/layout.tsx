import { copy } from "@/components/copy";
import { Document } from "@/components/document";

export const metadata = { ...copy.en.meta, icons: { icon: "/embota.svg" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Document lang="en">{children}</Document>;
}
