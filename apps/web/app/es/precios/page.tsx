import { Pricing } from "@/components/pricing";
export const metadata = {
  title: "Precios · Embota",
  description:
    "Prueba dos páginas ilustradas gratis. Elige tu cuento digital o revisa todas las ilustraciones antes de imprimir.",
  alternates: { languages: { en: "/pricing", es: "/es/precios" } },
};
export default function Page() {
  return <Pricing lang="es" />;
}
