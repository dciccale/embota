import { Pricing } from "@/components/pricing";
export const metadata = {
  title: "Pricing · Embota",
  description:
    "See two illustrated pages for free. Choose a digital storybook or review every illustration before printing.",
  alternates: { languages: { en: "/pricing", es: "/es/precios" } },
};
export default function Page() {
  return <Pricing lang="en" />;
}
