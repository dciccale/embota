import { Credits } from "@clipin/convex-credits";
import { ConvexError } from "convex/values";
import { isPaid } from "../catalog";
import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { personalAccount } from "./workspaces";

export const packs = new Credits(components.credits);

export async function packBalance(ctx: QueryCtx, actorId: string) {
  const account = await personalAccount(ctx, actorId);
  return account ? packs.balance(ctx, { owner: account._id }) : 0;
}

export async function reserveRedraw(
  ctx: MutationCtx,
  book: Doc<"books">,
  actorId: string,
) {
  if (!book.edition) return;
  if (!isPaid(book.edition) || book.pendingRedraw)
    throw new ConvexError("Redraw unavailable.");
  let packChargeId: string | undefined;
  if (!book.redraws) {
    const account = await personalAccount(ctx, actorId);
    if (!account || !(await packs.balance(ctx, { owner: account._id })))
      throw new ConvexError("No redraws left for this book.");
    const charge = await packs.reserve(ctx, {
      owner: account._id,
      amount: 1,
      reference: book._id,
      key: "redraw:" + crypto.randomUUID(),
      reason: "Redraw",
    });
    packChargeId = charge.chargeId;
  }
  await ctx.db.patch("books", book._id, { pendingRedraw: true, packChargeId });
}

export async function settleRedraw(
  ctx: MutationCtx,
  book: Doc<"books">,
  saved: boolean,
) {
  if (!book.pendingRedraw) return;
  const chargeId = book.packChargeId;
  if (chargeId) {
    if (saved)
      await packs.complete(ctx, { chargeId, key: "complete:" + chargeId });
    else await packs.release(ctx, { chargeId, key: "release:" + chargeId });
  } else if (saved) {
    if (!book.redraws) throw Error("Missing redraw allowance");
    await ctx.db.patch("books", book._id, { redraws: book.redraws - 1 });
  }
  await ctx.db.patch("books", book._id, {
    pendingRedraw: undefined,
    packChargeId: undefined,
  });
}
