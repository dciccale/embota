import Stripe from "stripe";
import { lookupKey, type Offer, offers } from "./catalog";

const sandbox = "acct_1UomRiKooh0iv7XT";
export const developmentSite =
  "https://acrobatic-possum-399.eu-west-1.convex.site";
export const productionSite =
  "https://focused-mandrill-499.eu-west-1.convex.site";

export function generationReady() {
  const env = process.env;
  if (env.CONVEX_SITE_URL === developmentSite) return true;
  return !!(
    env.CONVEX_SITE_URL === productionSite &&
    env.OPENAI_API_KEY &&
    (env.GOOGLE_CLOUD_PROJECT ? env.VERTEX_FEDERATION : env.GEMINI_API_KEY) &&
    env.R2_BUCKET === "embota-prd" &&
    (env.R2_ACCOUNT_ID || env.R2_ENDPOINT) &&
    env.R2_ACCESS_KEY_ID &&
    env.R2_SECRET_ACCESS_KEY
  );
}

export function stripeConfig() {
  const {
    CONVEX_SITE_URL: site,
    STRIPE_SECRET_KEY: key,
    STRIPE_ACCOUNT_ID: account,
  } = process.env;
  if (!key) return null;
  if (site === developmentSite && /^(sk|rk)_test_/.test(key))
    return { key, account: sandbox, live: false };
  if (
    site === productionSite &&
    /^rk_live_/.test(key) &&
    account &&
    /^acct_[A-Za-z0-9]+$/.test(account) &&
    account !== sandbox
  )
    return { key, account, live: true };
  return null;
}

export function checkoutMode() {
  const config = stripeConfig();
  if (!config || !process.env.STRIPE_WEBHOOK_SECRET || !generationReady())
    return "unavailable";
  if (!config.live) return "sandbox";
  return process.env.APP_ORIGIN === "https://embota.com" &&
    process.env.STRIPE_LIVE_ENABLED === "true"
    ? "live"
    : "unavailable";
}

export async function connect(
  config: NonNullable<ReturnType<typeof stripeConfig>>,
) {
  const stripe = new Stripe(config.key);
  const account = await stripe.accounts.retrieveCurrent();
  if (
    account.id !== config.account ||
    (config.live && !account.charges_enabled)
  )
    throw Error("Unexpected or inactive Stripe account.");
  return stripe;
}
export function stripeMetadata(plan: Offer): Record<string, string> {
  const product = offers[plan];
  return {
    app: "embota",
    version: "1",
    plan,
    redraws: String(product.redraws),
    ...("pages" in product
      ? { pages: String(product.pages), print: String(product.print) }
      : {}),
    ...("nameEs" in product ? { name_es: product.nameEs } : {}),
  };
}

export function checkoutAmounts(session: {
  amount_subtotal?: number | null;
  amount_total?: number | null;
  total_details?: { amount_discount?: number | null } | null;
}) {
  const subtotal = session.amount_subtotal;
  const total = session.amount_total;
  const discount = session.total_details?.amount_discount ?? 0;
  if (
    typeof subtotal !== "number" ||
    !Number.isInteger(subtotal) ||
    typeof total !== "number" ||
    !Number.isInteger(total) ||
    !Number.isInteger(discount) ||
    discount < 0 ||
    total < 0 ||
    total > subtotal ||
    Math.max(0, subtotal - discount) !== total
  )
    return null;
  return { subtotal, total };
}

export function sessionPaid(session: {
  payment_status: string;
  amount_total?: number | null;
}) {
  return (
    session.payment_status === "paid" ||
    (session.payment_status === "no_payment_required" &&
      session.amount_total === 0)
  );
}

export async function findPrice(
  stripe: Stripe,
  plan: Offer,
  { live, configure = false }: { live: boolean; configure?: boolean },
): Promise<string | null> {
  const {
    data: [p],
  } = await stripe.prices.list({
    lookup_keys: [lookupKey(plan)],
    expand: ["data.product"],
  });
  if (!p) return null;
  const product = p.product;
  const entries = Object.entries(stripeMetadata(plan));
  if (
    p.livemode !== live ||
    !p.active ||
    p.currency !== "eur" ||
    p.unit_amount !== offers[plan].cents ||
    p.type !== "one_time" ||
    (p.tax_behavior !== "inclusive" &&
      (!configure || p.tax_behavior !== "unspecified")) ||
    typeof product === "string" ||
    product.deleted ||
    !product.active ||
    product.livemode !== live ||
    product.name !== offers[plan].name ||
    entries.some(([key, value]) => product.metadata[key] !== value) ||
    (!configure && entries.some(([key, value]) => p.metadata[key] !== value))
  )
    throw Error("Unexpected Stripe price for " + plan);
  if (
    configure &&
    (p.tax_behavior === "unspecified" ||
      entries.some(([key, value]) => p.metadata[key] !== value))
  ) {
    await stripe.prices.update(p.id, {
      tax_behavior: "inclusive",
      metadata: stripeMetadata(plan),
    });
    return findPrice(stripe, plan, { live });
  }
  return p.id;
}
