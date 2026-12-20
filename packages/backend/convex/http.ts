import { httpRouter } from "convex/server";
import { Webhook } from "svix";
import { z } from "zod";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";

const http = httpRouter();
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
