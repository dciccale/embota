import { spawnSync } from "node:child_process";
import type Stripe from "stripe";
import { catalog, lookupKey, offers } from "../catalog";
import {
  connect,
  developmentSite,
  findPrice,
  productionSite,
  stripeConfig,
  stripeMetadata,
} from "../stripe";

const mode = process.argv[2];
const live = mode === "production";
const site = live ? productionSite : developmentSite;
const deployment = new URL(site).hostname.split(".")[0];

function convex(args: string[], input?: string) {
  const result = spawnSync(
    "convex",
    ["env", ...args, "--deployment", deployment],
    {
      input,
      encoding: "utf8",
    },
  );
  if (result.status !== 0) throw Error("Convex environment operation failed.");
  return result.stdout.trim();
}

async function setup() {
  if ((mode !== "sandbox" && !live) || process.env.CONVEX_DEPLOY_KEY)
    throw Error("Select sandbox or production with the Convex CLI signed in.");
  if (
    !live &&
    (process.env.CONVEX_DEPLOYMENT !== "dev:acrobatic-possum-399" ||
      process.env.CONVEX_SITE_URL !== developmentSite)
  )
    throw Error("Expected the Embota development deployment.");
  // Use a separate provisioning key for catalog and endpoint writes.
  // The runtime key never needs these permissions.
  const localKey = live ? undefined : process.env.STRIPE_SECRET_KEY;
  const key = localKey ?? convex(["get", "STRIPE_SECRET_KEY"]);
  process.env.CONVEX_SITE_URL = site;
  process.env.STRIPE_SECRET_KEY = key;
  if (live)
    process.env.STRIPE_ACCOUNT_ID = convex(["get", "STRIPE_ACCOUNT_ID"]);
  const config = stripeConfig();
  if (
    !config ||
    config.live !== live ||
    (live && config.account !== "acct_1UomPoKmWGt1YAsW")
  )
    throw Error("Check the Stripe account and key mode.");
  if (live && convex(["get", "STRIPE_LIVE_ENABLED"]) !== "false")
    throw Error("Pause live checkout before provisioning.");
  const runtime = await connect(config);
  const provisioningKey = process.env.STRIPE_PROVISIONING_KEY;
  if (live && !provisioningKey?.startsWith("rk_live_"))
    throw Error("Use a restricted live provisioning key.");
  const stripe =
    live && provisioningKey
      ? await connect({ ...config, key: provisioningKey })
      : runtime;
  const url = site + "/stripe/webhook";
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
    (endpoint.livemode !== live ||
      endpoint.status !== "enabled" ||
      endpoint.metadata.app !== "embota" ||
      events.some((e) => !endpoint.enabled_events.includes(e)))
  )
    throw Error("Check the existing webhook configuration.");
  for (const plan of catalog) {
    const { name, cents } = offers[plan];
    const metadata = stripeMetadata(plan);
    const lookup_key = lookupKey(plan);
    if (!(await findPrice(stripe, plan, { live, configure: true }))) {
      const { data } = await stripe.products.search({
        query: "metadata['app']:'embota' AND metadata['plan']:'" + plan + "'",
      });
      if (
        data.length > 1 ||
        (data[0] &&
          (data[0].livemode !== live ||
            !data[0].active ||
            data[0].name !== name ||
            Object.entries(metadata).some(
              ([k, v]) => data[0].metadata[k] !== v,
            )))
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
    }
    if (!(await findPrice(runtime, plan, { live })))
      throw Error("Price verification failed.");
    console.log(
      "Verified",
      lookup_key,
      name,
      cents,
      "EUR cents, inclusive, one-time",
      metadata,
    );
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
      {
        idempotencyKey: live
          ? "embota_prod_webhook_v1"
          : "embota_dev_webhook_v1",
      },
    );
    if (created.livemode !== live || !created.secret)
      throw Error("Missing webhook signing secret.");
    convex(["set", "STRIPE_WEBHOOK_SECRET"], created.secret);
  } else if (!convex(["get", "STRIPE_WEBHOOK_SECRET"]).startsWith("whsec_"))
    throw Error("Restore the existing webhook signing secret in Convex.");
  if (localKey) convex(["set", "STRIPE_SECRET_KEY"], key);
  if (
    convex(["get", "STRIPE_SECRET_KEY"]) !== key ||
    !convex(["get", "STRIPE_WEBHOOK_SECRET"]).startsWith("whsec_")
  )
    throw Error("Check Convex credentials.");
  console.log("Verified Stripe catalog and webhook for", mode);
}
setup().catch((err: unknown) => {
  console.error(
    err instanceof Error && !("type" in err)
      ? err.message
      : "Stripe setup failed. Check account permissions and catalog settings.",
  );
  process.exitCode = 1;
});
