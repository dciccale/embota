"use node";
import { ConvexError, v } from "convex/values";
import { checkoutMode, connect, findPrice, stripeConfig } from "../stripe";
import { internal } from "./_generated/api";
import { action, internalAction } from "./_generated/server";
import { appOrigin } from "./access";
import { plan } from "./schema";

export const open = action({
  args: { bookId: v.id("books"), plan, cancel: v.optional(v.boolean()) },
  handler: async (ctx, { bookId, plan, cancel }): Promise<string | null> => {
    if (!(await ctx.auth.getUserIdentity()))
      throw new ConvexError("Sign in first.");
    if (cancel && (await ctx.runMutation(internal.billing.abandon, { bookId })))
      return null;
    const config = stripeConfig();
    if (!config || (!cancel && checkoutMode() === "unavailable"))
      throw new ConvexError("Checkout is temporarily unavailable.");
    const order = await ctx.runMutation(internal.billing.reserve, {
      bookId,
      plan,
    });
    const stripe = await connect(config);
    const metadata = {
      app: "embota",
      orgId: order.workspaceId,
      bookId,
      orderId: order._id,
      plan,
    };
    const returnUrl =
      (appOrigin() ?? "http://localhost:3000") + "/app/books/" + bookId;
    const create = async () => {
      const price = await findPrice(stripe, plan, { live: config.live });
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
          metadata,
          payment_intent_data: { metadata },
          integration_identifier: "embota_book_zqhalpve",
          client_reference_id: order._id,
          success_url: returnUrl + "?checkout=success",
          cancel_url: returnUrl,
          adaptive_pricing: { enabled: false },
        },
        { idempotencyKey: "embota-" + order._id },
      );
    };
    const session = order.sessionId
      ? await stripe.checkout.sessions.retrieve(order.sessionId)
      : await create();
    if (
      session.livemode !== config.live ||
      session.metadata?.orderId !== order._id ||
      session.amount_total !== order.cents ||
      session.currency !== "eur"
    )
      throw Error("Invalid checkout.");
    await ctx.runMutation(internal.billing.bind, {
      orderId: order._id,
      sessionId: session.id,
    });
    if (session.status === "complete")
      throw new ConvexError(
        "Payment is processing. The book will update automatically.",
      );
    if (cancel || session.status === "expired") {
      if (session.status !== "expired")
        await stripe.checkout.sessions.expire(session.id);
      await ctx.runMutation(internal.billing.settle, {
        orgId: order.workspaceId,
        bookId,
        orderId: order._id,
        plan,
        sessionId: session.id,
        cents: order.cents,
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
