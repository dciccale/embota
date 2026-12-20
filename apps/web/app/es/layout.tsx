import { copy } from "@/components/copy";
import { Document } from "@/components/document";

export const metadata = { ...copy.es.meta, icons: { icon: "/embota.svg" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Document lang="es">{children}</Document>;
}
