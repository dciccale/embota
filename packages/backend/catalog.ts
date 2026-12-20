export const offers = {
  storybook: { name: "Storybook", cents: 999, redraws: 3 },
  studio: { name: "Studio", cents: 1499, redraws: 10 },
  upgrade: { name: "Studio upgrade", cents: 500, redraws: 7 },
  redraws: { name: "10 redraws", cents: 399, redraws: 10 },
} as const;
export type Offer = keyof typeof offers;
export const lookupKey = (plan: Offer) => "embota_" + plan + "_eur_v1";
export function price(plan: Offer, locale: "en" | "es" = "en") {
  return new Intl.NumberFormat(locale === "es" ? "es-ES" : "en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  }).format(offers[plan].cents / 100);
}
