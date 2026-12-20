import { spawnSync } from "node:child_process";
import type Stripe from "stripe";
import { lookupKey, type Offer, offers } from "../catalog";
import { connect, developmentSite, findPrice } from "../stripeSandbox";

function convex(args: string[], input?: string) {
  const result = spawnSync("convex", ["env", ...args], {
    input,
    encoding: "utf8",
  });
  if (result.status !== 0) throw Error("Convex environment operation failed.");
  return result.stdout.trim();
}

async function setup() {
  const {
    STRIPE_SECRET_KEY: localKey,
    CONVEX_DEPLOYMENT,
    CONVEX_SITE_URL,
  } = process.env;
  if (
    CONVEX_DEPLOYMENT !== "dev:acrobatic-possum-399" ||
    process.env.CONVEX_DEPLOY_KEY
  )
    throw Error("Use Embota development and its sandbox key.");
  const key = localKey ?? convex(["get", "STRIPE_SECRET_KEY"]);
  const stripe = await connect(key, CONVEX_SITE_URL);
  const url = developmentSite + "/stripe/webhook";
  const events: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "checkout.session.expired",
  ];
  const endpoints = await stripe.webhookEndpoints.list({ limit: 100 });
  if (endpoints.has_more)
    throw Error("Review existing webhook endpoints first.");
  const endpoint = endpoints.data.find((e) => e.url === url);
  if (
    endpoint &&
    (endpoint.livemode ||
      endpoint.status !== "enabled" ||
      endpoint.metadata.app !== "embota" ||
      events.some((e) => !endpoint.enabled_events.includes(e)))
  )
    throw Error("Check the existing webhook configuration.");
  for (const plan of Object.keys(offers) as Offer[]) {
    const { name, cents, redraws } = offers[plan];
    const metadata = {
      app: "embota",
      version: "1",
      plan,
      redraws: String(redraws),
    };
    const lookup_key = lookupKey(plan);
    if (!(await findPrice(stripe, plan, true))) {
      const { data } = await stripe.products.search({
        query: "metadata['app']:'embota' AND metadata['plan']:'" + plan + "'",
      });
      if (
        data.length > 1 ||
        (data[0] && (!data[0].active || data[0].metadata.version !== "1"))
      )
        throw Error("Review existing " + plan + " product.");
      const product =
        data[0] ??
        (await stripe.products.create(
          { name, metadata },
          { idempotencyKey: lookup_key + "_product" },
        ));
      const p = await stripe.prices.create(
        {
          product: product.id,
          currency: "eur",
          unit_amount: cents,
          tax_behavior: "inclusive",
          lookup_key,
          metadata,
        },
        { idempotencyKey: lookup_key + "_price" },
      );
      if (!product.default_price)
        await stripe.products.update(product.id, { default_price: p.id });
      if (!(await findPrice(stripe, plan)))
        throw Error("Price verification failed.");
    }
    console.log("Verified", lookup_key);
  }
  if (!endpoint) {
    const created = await stripe.webhookEndpoints.create(
      {
        url,
        enabled_events: events,
        metadata: { app: "embota" },
        api_version: stripe.getApiField(
          "version",
        ) as Stripe.WebhookEndpointCreateParams.ApiVersion,
      },
      { idempotencyKey: "embota_dev_webhook_v1" },
    );
    if (!created.secret) throw Error("Missing webhook signing secret.");
    convex(["set", "STRIPE_WEBHOOK_SECRET"], created.secret);
  } else if (!convex(["get", "STRIPE_WEBHOOK_SECRET"]).startsWith("whsec_"))
    throw Error("Restore the existing webhook signing secret in Convex.");
  if (localKey) convex(["set", "STRIPE_SECRET_KEY"], key);
  if (
    convex(["get", "STRIPE_SECRET_KEY"]) !== key ||
    !convex(["get", "STRIPE_WEBHOOK_SECRET"]).startsWith("whsec_")
  )
    throw Error("Check Convex development credentials.");
  console.log("Verified embota-sandbox and configured Convex development.");
}
setup().catch((err: unknown) => {
  console.error(
    err instanceof Error && !("type" in err)
      ? err.message
      : "Stripe sandbox setup failed. Check account permissions and catalog settings.",
  );
  process.exitCode = 1;
});
