export const sample = { pages: 2, corrections: 1 } as const;
// Shared libraries are free. People includes the owner and open invitations.
export const libraryLimits = { owned: 3, people: 12 } as const;

// The fewest pages in a book on any plan. The cover is extra.
export const minPages = 8;
export const offers = {
  mini: {
    name: "Mini",
    cents: 299,
    redraws: 1,
    pages: minPages,
    print: false,
    onSale: true,
  },
  plus: {
    name: "Plus",
    cents: 499,
    redraws: 2,
    pages: 10,
    print: false,
    onSale: true,
  },
  pro: {
    name: "Pro",
    cents: 999,
    redraws: 3,
    pages: 20,
    print: true,
    onSale: true,
  },
  redraws_5: { name: "5 redraws", cents: 99, redraws: 5, onSale: true },
  redraws_15: { name: "15 redraws", cents: 249, redraws: 15, onSale: true },
  redraws_40: { name: "40 redraws", cents: 599, redraws: 40, onSale: true },
  language: {
    name: "Another language",
    nameEs: "Otro idioma",
    cents: 199,
    redraws: 0,
    onSale: true,
  },
  // Existing purchases retain their original allowances.
  storybook: {
    name: "Storybook",
    cents: 999,
    redraws: 3,
    pages: 20,
    print: true,
    onSale: false,
  },
  studio: {
    name: "Studio",
    cents: 1499,
    redraws: 10,
    pages: 20,
    print: true,
    onSale: false,
  },
  upgrade: { name: "Studio upgrade", cents: 500, redraws: 7, onSale: false },
  redraws: { name: "10 redraws", cents: 399, redraws: 10, onSale: false },
} as const;
export const bookPlans = ["mini", "plus", "pro"] as const;
// A science book has one length, so it has one plan.
export const sciencePlan = "plus" as const;
export const packs = ["redraws_5", "redraws_15", "redraws_40"] as const;
export const catalog = [...bookPlans, ...packs, "language"] as const;
export type Pack = (typeof packs)[number];
export type BookPlan = (typeof bookPlans)[number] | "storybook" | "studio";
export type Edition = BookPlan | "unpaid" | "preview" | undefined;

export function isPack(plan: Offer): plan is Pack {
  return packs.some((pack) => pack === plan);
}
export function isOffer(value: string): value is Offer {
  return Object.keys(offers).includes(value);
}
export function isPaid(edition: Edition): edition is BookPlan {
  return !!edition && edition !== "preview" && edition !== "unpaid";
}
export function canPrint(edition: Edition) {
  return !edition || (isPaid(edition) && offers[edition].print);
}
export function canUseDrafts(edition: Edition) {
  return !edition || edition === "studio";
}
export type Offer = keyof typeof offers;
export const lookupKey = (plan: Offer) => "embota_" + plan + "_eur_v1";
export function price(plan: Offer, locale: "en" | "es" = "en") {
  return new Intl.NumberFormat(locale === "es" ? "es-ES" : "en-IE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  }).format(offers[plan].cents / 100);
}
