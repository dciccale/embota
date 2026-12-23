import { Pricing } from "@/components/pricing";
export const metadata = {
  title: "Precios · Embota",
  description:
    "Prueba una muestra ilustrada gratis. Compara Mini, Plus y Pro, los formatos PDF y los packs de redibujos. Un pago por cuento. Sin suscripción.",
  alternates: { languages: { en: "/pricing", es: "/es/precios" } },
};
export default function Page() {
  return <Pricing lang="es" />;
}
