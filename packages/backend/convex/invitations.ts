import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { z } from "zod";
import { libraryLimits } from "../catalog";
import { components, internal } from "./_generated/api";
import {
  action,
  internalMutation,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";
import { appOrigin } from "./access";
import {
  actor,
  deleted,
  ensureWorkspace,
  places,
  role,
  sharedAccess,
  teams,
  workspaceAccess,
  workspaceArg,
} from "./workspaces";

const limiter = new RateLimiter(components.rateLimiter, {
  invitations: { kind: "token bucket", period: HOUR, rate: 30, capacity: 12 },
});
const request = v.union(
  v.object({ email: v.string(), role }),
  v.object({ inviteId: v.string() }),
);
const invalid = "This invitation is unavailable. Ask for a new link.";
const full = `This library is full. It has room for ${libraryLimits.people} people.`;

async function digest(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ConvexError(invalid);
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
async function route(ctx: QueryCtx, inviteId: string) {
  const record = await ctx.db
    .query("invitationRoutes")
    .withIndex("by_inviteId", (q) => q.eq("inviteId", inviteId))
    .unique();
  if (!record) throw new ConvexError(invalid);
  return record;
}
async function verifiedEmail(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.email || identity.emailVerified !== true)
    throw new ConvexError(
      "Verify your primary email before using invitations.",
    );
  return identity.email.trim().toLowerCase();
}

export const pending = query({
  args: { ...workspaceArg, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { workspaceId, paginationOpts }) => {
    const active = await workspaceAccess(ctx, workspaceId);
    if (!active || active.personal || active.role === "member")
      return { page: [], isDone: true, continueCursor: "" };
    const result = await teams.listPendingInvites(
      ctx,
      active.actorId,
      active.slug,
      paginationOpts,
    );
    return {
      ...result,
      page: result.page.filter(
        (i) => i.role === "member" || active.role === "owner",
      ),
    };
  },
});
export const usage = query({
  args: workspaceArg,
  handler: async (ctx, { workspaceId }) => {
    const active = await workspaceAccess(ctx, workspaceId);
    if (!active || active.personal || active.role === "member") return null;
    const { members, invites } = await places(ctx, active);
    return members + invites.length;
  },
});
export const issue = internalMutation({
  args: { ...workspaceArg, request },
  handler: async (ctx, { workspaceId, request }) => {
    const prior =
      "inviteId" in request ? await route(ctx, request.inviteId) : null;
    if (prior && prior.workspaceId !== workspaceId)
      throw new ConvexError(invalid);
    const grant = "role" in request ? request.role : prior?.role;
    const access = await sharedAccess(
      ctx,
      workspaceId,
      grant === "admin" ? "owner" : "admin",
    );
    const userId = access.actorId;
    const own = await verifiedEmail(ctx);
    await limiter.limit(ctx, "invitations", { key: userId, throws: true });
    // Replacing an open invitation does not need another place.
    const { members, invites } = await places(ctx, access);
    const others = invites.filter((i) => i.inviteId !== prior?.inviteId);
    if (members + others.length >= libraryLimits.people)
      throw new ConvexError(full);
    const create = async (email: string, level: "admin" | "member") => {
      const address = email.toLowerCase().trim();
      if (!z.email().max(254).safeParse(address).success || address === own)
        throw new ConvexError("Enter another person's email address.");
      const profile = await ctx.db
        .query("collaborators")
        .withIndex("by_email", (q) => q.eq("email", address))
        .first();
      if (
        profile &&
        (await teams.getTeamBySlug(ctx, profile.userId, access.slug))
      )
        throw new ConvexError("This person is already a member.");
      return teams.createInvite(ctx, {
        userId,
        teamSlug: access.slug,
        email: address,
        role: level,
      });
    };
    const invite = await ("email" in request
      ? create(request.email, request.role)
      : teams.resendInvite(ctx, userId, request.inviteId)
    ).catch((error) => {
      if (error instanceof ConvexError && typeof error.data === "string")
        throw error;
      throw new ConvexError(
        "Check pending invitations. You can replace an existing link there.",
      );
    });
    if (prior) await ctx.db.delete("invitationRoutes", prior._id);
    await ctx.db.insert("invitationRoutes", {
      workspaceId,
      inviteId: invite.inviteId,
      tokenDigest: await digest(invite.token),
      invitedBy: userId,
      role: invite.role,
      expiresAt: invite.expiresAt,
    });
    return invite;
  },
});
export const revoke = mutation({
  args: { ...workspaceArg, inviteId: v.string() },
  handler: async (ctx, { workspaceId, inviteId }) => {
    const record = await route(ctx, inviteId);
    if (record.workspaceId !== workspaceId) throw new ConvexError(invalid);
    const { actorId } = await sharedAccess(
      ctx,
      workspaceId,
      record.role === "admin" ? "owner" : "admin",
    );
    await teams.revokeInvite(ctx, actorId, inviteId);
    await ctx.db.delete("invitationRoutes", record._id);
  },
});
// Inspect the link once without keeping its secret in a reactive subscription.
export const preview = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await actor(ctx);
    const hash = await digest(token);
    const route = await ctx.db
      .query("invitationRoutes")
      .withIndex("by_tokenDigest", (q) => q.eq("tokenDigest", hash))
      .unique();
    if (!route || route.expiresAt <= Date.now()) return null;
    const account = await ctx.db.get("workspaceAccounts", route.workspaceId);
    if (account?.kind.type !== "shared") return null;
    const team = await teams.getTeamState(ctx, account.teamPublicId);
    return team?.status === "active"
      ? { name: team.teamName, role: route.role }
      : null;
  },
});
export const accept = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const userId = await actor(ctx);
    const email = await verifiedEmail(ctx);
    const hash = await digest(token);
    const record = await ctx.db
      .query("invitationRoutes")
      .withIndex("by_tokenDigest", (q) => q.eq("tokenDigest", hash))
      .unique();
    if (
      !record ||
      record.expiresAt <= Date.now() ||
      (await deleted(ctx, record.invitedBy))
    )
      throw new ConvexError(invalid);
    const account = await ctx.db.get("workspaceAccounts", record.workspaceId);
    if (account?.kind.type !== "shared") throw new ConvexError(invalid);
    const state = await teams.getTeamState(ctx, account.teamPublicId);
    if (state?.status !== "active") throw new ConvexError(invalid);
    const sender = await teams.getTeamBySlug(
      ctx,
      record.invitedBy,
      state.teamSlug,
    );
    if (
      !sender?.access.canManageMembers ||
      (record.role === "admin" && sender.role !== "owner")
    )
      throw new ConvexError(invalid);
    const { members } = await places(ctx, {
      actorId: record.invitedBy,
      slug: state.teamSlug,
    });
    if (members >= libraryLimits.people) throw new ConvexError(full);
    await ensureWorkspace(ctx);
    const result = await teams
      .acceptInvite(ctx, { userId, email, token })
      .catch(() => {
        throw new ConvexError(
          "Check the link and sign in with the email that was invited.",
        );
      });
    if (result.teamPublicId !== account.teamPublicId)
      throw new ConvexError(invalid);
    await ctx.db.delete("invitationRoutes", record._id);
    return { slug: state.teamSlug };
  },
});

function mailConfig() {
  const {
    PLUNK_API_KEY: key,
    PLUNK_FROM_EMAIL: from,
    PLUNK_TEST_MODE: test,
  } = process.env;
  const origin = appOrigin();
  if (!key || !from || !origin || test !== "false") return null;
  return { key, from, origin };
}
export const emailEnabled = query({
  args: {},
  handler: async (ctx) => {
    await actor(ctx);
    return Boolean(mailConfig());
  },
});
export const invite = action({
  args: { ...workspaceArg, request, sendEmail: v.boolean() },
  handler: async (
    ctx,
    { sendEmail, ...args },
  ): Promise<{
    token: string;
    email: string;
    expiresAt: number;
    delivery: "sent" | "manual" | "failed";
  }> => {
    const mail = sendEmail ? mailConfig() : null;
    if (sendEmail && !mail)
      throw new ConvexError("Email delivery is off. Create a link instead.");
    const { token, inviteId, email, expiresAt, role } = await ctx.runMutation(
      internal.invitations.issue,
      args,
    );
    if (!mail) return { token, email, expiresAt, delivery: "manual" };
    // The fragment never reaches the HTTP server. Do not enqueue or log the link.
    const link = mail.origin + "/app/invitations#" + token;
    let delivery: "failed" | "sent" = "failed";
    try {
      const response = await fetch("https://next-api.useplunk.com/v1/send", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + mail.key,
          "Idempotency-Key": "embota-invite/" + inviteId,
        },
        body: JSON.stringify({
          from: mail.from,
          to: email,
          subject: "Your invitation to an Embota library",
          body:
            "<p>You have been invited to a shared Embota library as " +
            (role === "admin" ? "an administrator" : "a member") +
            '.</p><p><a href="' +
            link +
            '">Open invitation</a></p><p>Use the address that received this email. Your personal books stay private.</p>',
        }),
      });
      if (
        response.ok &&
        z
          .object({
            success: z.literal(true),
            data: z.object({
              emails: z.array(z.object({ email: z.string().min(1) })).length(1),
            }),
          })
          .safeParse(await response.json()).success
      )
        delivery = "sent";
    } catch {
      delivery = "failed";
    }
    await teams.recordDeliveryAttempt(ctx, {
      inviteId,
      state: delivery,
      transport: "plunk",
    });
    return { token, email, expiresAt, delivery };
  },
});
export const prune = internalMutation({
  args: {},
  handler: async (ctx) => {
    await teams.pruneInvitations(ctx, 100);
    const expired = await ctx.db
      .query("invitationRoutes")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", Date.now()))
      .take(100);
    for (const item of expired)
      await ctx.db.delete("invitationRoutes", item._id);
  },
});
