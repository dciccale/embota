import { registerRoutes } from "@convex-dev/stripe";
import { httpRouter } from "convex/server";
import { Webhook } from "svix";
import { z } from "zod";
import { isOffer } from "../catalog";
import { checkoutAmounts, sessionPaid, stripeConfig } from "../stripe";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";

import { serveMedia } from "./storage";

const http = httpRouter();
http.route({
  pathPrefix: "/media/",
  method: "GET",
  handler: httpAction(async (_ctx, req) => serveMedia(req)),
});
registerRoutes(http, components.stripe, {
  onEvent: async (ctx, event) => {
    const config = stripeConfig();
    if (
      !config ||
      event.livemode !== config.live ||
      (event.account && event.account !== config.account)
    )
      return;
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.expired":
      case "checkout.session.async_payment_failed": {
        const s = event.data.object,
          m = s.metadata;
        if (
          s.livemode !== config.live ||
          s.mode !== "payment" ||
          m?.app !== "embota" ||
          !m.orderId ||
          !m.orgId ||
          s.client_reference_id !== m.orderId
        )
          return;
        const failed =
          event.type === "checkout.session.expired" ||
          event.type === "checkout.session.async_payment_failed";
        if (!failed && !sessionPaid(s)) return;
        const plan = m.plan;
        if (!plan || !isOffer(plan)) throw Error("Invalid offer");
        const amounts = checkoutAmounts(s);
        await ctx.runMutation(internal.billing.settle, {
          orderId: m.orderId as Id<"orders">,
          sessionId: s.id,
          paid: !failed,
          cents: amounts?.subtotal ?? -1,
          paidCents: amounts?.total ?? -1,
          currency: s.currency ?? "",
          orgId: m.orgId,
          bookId: m.bookId,
          targetLanguage: m.targetLanguage,
          plan,
        });
      }
    }
  },
});
http.route({
  path: "/clerk",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.CLERK_WEBHOOK_SECRET;
    if (!secret) return new Response(null, { status: 503 });
    let event: unknown;
    try {
      event = new Webhook(secret).verify(await req.text(), {
        "svix-id": req.headers.get("svix-id") ?? "",
        "svix-signature": req.headers.get("svix-signature") ?? "",
        "svix-timestamp": req.headers.get("svix-timestamp") ?? "",
      });
    } catch {
      return new Response(null, { status: 401 });
    }
    const deleted = z
      .object({
        type: z.literal("user.deleted"),
        data: z.object({ id: z.string().regex(/^user_[A-Za-z0-9]+$/) }),
      })
      .safeParse(event);
    if (deleted.success)
      await ctx.runMutation(internal.workspaces.deleteAccount, {
        userId: deleted.data.data.id,
      });
    return new Response(null, { status: 204 });
  }),
});
export default http;
