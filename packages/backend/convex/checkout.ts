"use node";
import { ConvexError, v } from "convex/values";
import { isPack, type Offer } from "../catalog";
import {
  checkoutAmounts,
  checkoutMode,
  connect,
  findPrice,
  stripeConfig,
} from "../stripe";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { appOrigin } from "./access";
import { purchase } from "./schema";

const termsUrls = {
  en: "https://embota.com/terms",
  es: "https://embota.com/es/terminos",
} as const;

function termsConsent(locale: "es" | "en" | undefined, plan: Offer) {
  const es = locale === "es";
  const url = es ? termsUrls.es : termsUrls.en;
  if (isPack(plan))
    return es
      ? `Acepto las [Condiciones de uso](${url}), solicito la entrega inmediata de los redibujos digitales y reconozco que pierdo el derecho de desistimiento de 14 días al usarlos.`
      : `I accept the [Terms of Service](${url}), request immediate delivery of the digital redraws, and acknowledge I lose the 14-day right of withdrawal once used.`;
  return es
    ? `Acepto las [Condiciones de uso](${url}), solicito que la creación digital empiece de inmediato y reconozco que pierdo el derecho de desistimiento de 14 días una vez iniciada.`
    : `I accept the [Terms of Service](${url}), request immediate digital generation, and acknowledge I lose the 14-day right of withdrawal once generation starts.`;
}

export const open = action({
  args: {
    ...purchase,
    cancel: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    { bookId, plan, cancel, locale, targetLanguage },
  ): Promise<string | null> => {
    if (!(await ctx.auth.getUserIdentity()))
      throw new ConvexError("Sign in first.");
    if (cancel && !bookId) throw new ConvexError("Book required.");
    const pending =
      cancel && bookId
        ? await ctx.runMutation(internal.billing.abandon, { bookId })
        : null;
    if (cancel && !pending) return null;
    const config = stripeConfig();
    if (!config || (!cancel && checkoutMode() === "unavailable"))
      throw new ConvexError("Checkout is temporarily unavailable.");
    const order =
      pending ??
      (await ctx.runMutation(internal.billing.reserve, {
        bookId,
        plan,
        locale,
        targetLanguage,
      }));
    if (cancel && !order.sessionId)
      throw new ConvexError("Checkout no longer available.");
    const stripe = await connect(config);
    const metadata = {
      app: "embota",
      orgId: order.workspaceId,
      ...(bookId ? { bookId } : {}),
      ...(order.targetLanguage ? { targetLanguage: order.targetLanguage } : {}),
      orderId: order._id,
      plan: order.plan,
    };
    const returnUrl =
      (appOrigin() ?? "http://localhost:3000") +
      (bookId ? "/app/books/" + bookId : "/app");
    const create = async () => {
      const price = await findPrice(stripe, order.plan, { live: config.live });
      if (!price) throw new ConvexError("Price unavailable.");
      return stripe.checkout.sessions.create(
        {
          mode: "payment",
          branding_settings: {
            display_name: "Embota",
            background_color: "#fffbf2",
            button_color: "#cb4528",
          },
          line_items: [{ price, quantity: 1 }],
          allow_promotion_codes: true,
          metadata,
          payment_intent_data: { metadata },
          integration_identifier: "embota_book_zqhalpve",
          client_reference_id: order._id,
          success_url:
            returnUrl +
            "?checkout=success" +
            (order.plan === "language" ? "&order=" + order._id : ""),
          cancel_url: returnUrl,
          locale: order.locale,
          adaptive_pricing: { enabled: false },
          automatic_tax: { enabled: true },
          consent_collection: { terms_of_service: "required" },
          custom_text: {
            terms_of_service_acceptance: {
              message: termsConsent(order.locale, order.plan),
            },
          },
        },
        { idempotencyKey: "embota-" + order._id },
      );
    };
    const session = order.sessionId
      ? await stripe.checkout.sessions.retrieve(order.sessionId)
      : await create();
    const amounts = checkoutAmounts(session);
    if (
      session.livemode !== config.live ||
      session.metadata?.orderId !== order._id ||
      session.metadata?.targetLanguage !== order.targetLanguage ||
      !amounts ||
      amounts.subtotal !== order.cents ||
      session.currency !== "eur"
    )
      throw Error("Invalid checkout.");
    await ctx.runMutation(internal.billing.bind, {
      orderId: order._id,
      sessionId: session.id,
    });
    if (session.status === "complete")
      throw new ConvexError(
        "Payment is processing. Your purchase will update automatically.",
      );
    if (cancel || session.status === "expired") {
      if (session.status !== "expired")
        await stripe.checkout.sessions.expire(session.id);
      await ctx.runMutation(internal.billing.settle, {
        orgId: order.workspaceId,
        bookId,
        targetLanguage: order.targetLanguage,
        orderId: order._id,
        plan: order.plan,
        sessionId: session.id,
        cents: amounts.subtotal,
        paidCents: amounts.total,
        currency: "eur",
        paid: false,
      });
      return null;
    }
    if (!session.url) throw new ConvexError("Checkout unavailable.");
    return session.url;
  },
});
// Stripe reports the expiry to the webhook, which closes the order.
export const expire = internalAction({
  args: { sessionId: v.string() },
  handler: async (_ctx, { sessionId }) => {
    const config = stripeConfig();
    if (!config) throw Error("Stripe is not configured.");
    const stripe = await connect(config);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.status === "open")
      await stripe.checkout.sessions.expire(sessionId);
  },
});
