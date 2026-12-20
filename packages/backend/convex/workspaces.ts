import { TeamsClient } from "@clipin/convex-teams";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
} from "./_generated/server";

const teams = new TeamsClient(components.teams);

async function personalAccount(ctx: QueryCtx, userId: string) {
  return ctx.db
    .query("workspaceAccounts")
    .withIndex("by_personalOwner", (q) => q.eq("kind.userId", userId))
    .unique();
}

function deleted(ctx: QueryCtx, userId: string) {
  return ctx.db
    .query("deletedAccounts")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
}

async function actor(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity?.subject || !/^[a-zA-Z0-9_-]+$/.test(identity.subject))
    throw new ConvexError("Sign in first.");
  if (await deleted(ctx, identity.subject))
    throw new ConvexError("Account unavailable.");
  return identity.subject;
}

async function authorize(
  ctx: QueryCtx,
  account: Doc<"workspaceAccounts">,
  actorId: string,
) {
  const team = await teams.getTeamState(ctx, account.teamPublicId);
  if (
    account.kind.type !== "personal" ||
    account.kind.userId !== actorId ||
    team?.status !== "active" ||
    team.ownerUserId !== actorId
  )
    throw new ConvexError("Workspace unavailable.");
  const member = await teams.getTeamBySlug(ctx, actorId, team.teamSlug);
  if (
    member?.teamPublicId !== account.teamPublicId ||
    member.role !== "owner" ||
    !member.access.canWrite
  )
    throw new ConvexError("Workspace unavailable.");
  return { workspaceId: account._id, actorId };
}

export async function currentWorkspace(ctx: QueryCtx) {
  const actorId = await actor(ctx);
  const account = await personalAccount(ctx, actorId);
  return account ? authorize(ctx, account, actorId) : null;
}

export async function requireWorkspace(ctx: QueryCtx) {
  const current = await currentWorkspace(ctx);
  if (!current) throw new ConvexError("Workspace unavailable.");
  return current;
}

async function personalTeamId(ctx: QueryCtx, userId: string) {
  let cursor: string | null = null;
  for (;;) {
    const owned = await teams.listOwnedTeams(ctx, userId, {
      numItems: 100,
      cursor,
    });
    const personal = owned.page.find(
      (team) => team.personal && team.status === "active",
    );
    if (personal) return personal.teamPublicId;
    if (owned.isDone)
      throw new ConvexError("Could not open your personal workspace.");
    cursor = owned.continueCursor;
  }
}

export async function ensureWorkspace(ctx: MutationCtx) {
  const userId = await actor(ctx);
  const existing = await personalAccount(ctx, userId);
  if (existing) return authorize(ctx, existing, userId);

  // The selected/default team can be shared. Only bind a personal team here.
  await teams.ensurePersonalTeam(ctx, { userId, name: "Personal workspace" });
  const workspaceId = await ctx.db.insert("workspaceAccounts", {
    teamPublicId: await personalTeamId(ctx, userId),
    kind: { type: "personal", userId },
    createdBy: userId,
  });
  return { workspaceId, actorId: userId };
}

export const ensure = mutation({
  args: {},
  handler: async (ctx) => (await ensureWorkspace(ctx)).workspaceId,
});

export const deleteAccount = internalMutation({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => {
    // Reject duplicate webhooks and prevent a stale session from provisioning again.
    if (await deleted(ctx, userId)) return;
    await ctx.db.insert("deletedAccounts", { userId });
    const account = await personalAccount(ctx, userId);
    if (account) {
      const state = await teams.getTeamState(ctx, account.teamPublicId);
      if (state) await teams.deleteTeam(ctx, userId, account.teamPublicId);
      await ctx.db.delete("workspaceAccounts", account._id);
      await ctx.scheduler.runAfter(0, internal.assets.purge, {
        workspaceId: account._id,
      });
    }
    const settings = await ctx.db
      .query("settings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (settings) await ctx.db.delete("settings", settings._id);
    await ctx.scheduler.runAfter(0, internal.workspaces.detachMemberships, {
      userId,
    });
  },
});

export const detachMemberships = internalMutation({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => {
    const batch = await teams.removeUserMemberships(ctx, userId);
    if (!batch.isDone)
      await ctx.scheduler.runAfter(0, internal.workspaces.detachMemberships, {
        userId,
      });
  },
});
