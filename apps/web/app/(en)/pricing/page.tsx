import { Pricing } from "@/components/pricing";
export const metadata = {
  title: "Pricing · Embota",
  description:
    "Try a free illustrated sample. Compare Mini, Plus and Pro, PDF formats and redraw packs. One payment per book. No subscription.",
  alternates: { languages: { en: "/pricing", es: "/es/precios" } },
};
export default function Page() {
  return <Pricing lang="en" />;
}
