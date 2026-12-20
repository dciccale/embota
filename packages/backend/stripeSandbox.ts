import Stripe from "stripe";
import { lookupKey, type Offer, offers } from "./catalog";

const sandbox = "acct_1UomRiKooh0iv7XT";
export const developmentSite =
  "https://acrobatic-possum-399.eu-west-1.convex.site";
export async function connect(
  key: string | undefined,
  site: string | undefined,
) {
  if (site !== developmentSite || !key || !/^(sk|rk)_test_/.test(key))
    throw Error("Embota development requires a Stripe sandbox key.");
  const stripe = new Stripe(key);
  if ((await stripe.accounts.retrieveCurrent()).id !== sandbox)
    throw Error("Expected embota-sandbox.");
  return stripe;
}
export async function findPrice(
  stripe: Stripe,
  plan: Offer,
  configure = false,
): Promise<string | null> {
  const {
    data: [p],
  } = await stripe.prices.list({
    lookup_keys: [lookupKey(plan)],
    expand: ["data.product"],
  });
  if (!p) return null;
  const product = p.product;
  if (
    p.livemode ||
    !p.active ||
    p.currency !== "eur" ||
    p.unit_amount !== offers[plan].cents ||
    p.type !== "one_time" ||
    (p.tax_behavior !== "inclusive" &&
      (!configure || p.tax_behavior !== "unspecified")) ||
    typeof product === "string" ||
    product.deleted ||
    !product.active ||
    product.metadata.app !== "embota" ||
    product.metadata.plan !== plan ||
    product.metadata.redraws !== String(offers[plan].redraws) ||
    product.metadata.version !== "1"
  )
    throw Error("Unexpected Stripe price for " + plan);
  if (
    configure &&
    (p.tax_behavior === "unspecified" || p.metadata.app !== "embota")
  ) {
    await stripe.prices.update(p.id, {
      tax_behavior: "inclusive",
      metadata: {
        app: "embota",
        version: "1",
        plan,
        redraws: String(offers[plan].redraws),
      },
    });
    return findPrice(stripe, plan);
  }
  return p.id;
}
