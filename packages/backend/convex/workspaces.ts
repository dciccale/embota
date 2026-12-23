import { TeamsClient } from "@clipin/convex-teams";
import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { packs } from "../catalog";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  mutation,
  type QueryCtx,
  query,
} from "./_generated/server";

export const teams = new TeamsClient(components.teams);

export async function personalAccount(ctx: QueryCtx, userId: string) {
  return ctx.db
    .query("workspaceAccounts")
    .withIndex("by_personalOwner", (q) => q.eq("kind.userId", userId))
    .unique();
}

export function deleted(ctx: QueryCtx, userId: string) {
  return ctx.db
    .query("deletedAccounts")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
}

export async function actor(ctx: QueryCtx) {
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
    team?.status !== "active" ||
    (account.kind.type === "personal" &&
      (account.kind.userId !== actorId || team.ownerUserId !== actorId))
  )
    throw new ConvexError("Workspace unavailable.");
  const member = await teams.getTeamBySlug(ctx, actorId, team.teamSlug);
  if (
    member?.teamPublicId !== account.teamPublicId ||
    (account.kind.type === "personal" && member.role !== "owner") ||
    !member.access.canWrite
  )
    throw new ConvexError("Workspace unavailable.");
  return {
    workspaceId: account._id,
    actorId,
    role: member.role,
    name: member.name,
    personal: account.kind.type === "personal",
    slug: member.slug,
    teamId: member.teamId,
    teamPublicId: member.teamPublicId,
    isDefault: member.isDefaultTeam,
  };
}

export async function currentWorkspace(ctx: QueryCtx) {
  const actorId = await actor(ctx);
  const selected = await teams.getActiveTeam(ctx, actorId);
  const account = selected
    ? await accountForTeam(ctx, selected.teamPublicId)
    : await personalAccount(ctx, actorId);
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
  const identity = await ctx.auth.getUserIdentity();
  const email = identity?.emailVerified
    ? identity.email?.trim().toLowerCase()
    : undefined;
  const name =
    identity?.name?.trim().slice(0, 80) ||
    email?.split("@")[0] ||
    "Book creator";
  const profile = await collaborator(ctx, userId);
  if (!profile) await ctx.db.insert("collaborators", { userId, name, email });
  else if (profile.email !== email || profile.name !== name)
    await ctx.db.patch("collaborators", profile._id, { name, email });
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
      // Each buyer can have at most one pending checkout per pack size.
      for (const plan of packs) {
        const order = await ctx.db
          .query("orders")
          .withIndex("by_buyer_plan_status", (q) =>
            q.eq("actorId", userId).eq("plan", plan).eq("status", "pending"),
          )
          .unique();
        if (order?.sessionId)
          await ctx.scheduler.runAfter(0, internal.checkout.expire, {
            sessionId: order.sessionId,
          });
        else if (order)
          await ctx.db.patch("orders", order._id, { status: "expired" });
      }
      const state = await teams.getTeamState(ctx, account.teamPublicId);
      if (state) await teams.deleteTeam(ctx, userId, account.teamPublicId);
      await ctx.db.delete("workspaceAccounts", account._id);
      await ctx.scheduler.runAfter(0, internal.assets.closeWorkspace, {
        workspaceId: account._id,
        cursor: null,
      });
    }
    const settings = await ctx.db
      .query("settings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (settings) await ctx.db.delete("settings", settings._id);
    const profile = await collaborator(ctx, userId);
    if (profile) await ctx.db.delete("collaborators", profile._id);
    await ctx.scheduler.runAfter(0, internal.workspaces.resolveOwnership, {
      userId,
      cursor: null,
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

function collaborator(ctx: QueryCtx, userId: string) {
  return ctx.db
    .query("collaborators")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
}
function accountForTeam(ctx: QueryCtx, publicId: string) {
  return ctx.db
    .query("workspaceAccounts")
    .withIndex("by_teamPublicId", (q) => q.eq("teamPublicId", publicId))
    .unique();
}
export const workspaceArg = { workspaceId: v.id("workspaceAccounts") };
export const role = v.union(v.literal("admin"), v.literal("member"));
export async function sharedAccess(
  ctx: QueryCtx,
  id: Id<"workspaceAccounts">,
  level: "owner" | "admin" | "member",
) {
  const current = await requireWorkspace(ctx);
  if (
    current.workspaceId !== id ||
    current.personal ||
    (level === "owner" && current.role !== "owner") ||
    (level === "admin" && current.role === "member")
  )
    throw new ConvexError("You cannot make that change in this workspace.");
  return current;
}
export const current = query({
  args: {},
  handler: async (ctx) => {
    const current = await currentWorkspace(ctx);
    if (!current) return null;
    const { workspaceId, name, role, personal, isDefault } = current;
    return {
      workspaceId,
      name: personal ? "Personal library" : name,
      role,
      personal,
      isDefault,
    };
  },
});
export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const userId = await actor(ctx);
    const result = await teams.listTeams(ctx, userId, paginationOpts);
    const page = await Promise.all(
      result.page.map(async (team) => {
        const account = await accountForTeam(ctx, team.teamPublicId);
        if (
          !account ||
          team.status !== "active" ||
          (account.kind.type === "personal" && account.kind.userId !== userId)
        )
          return null;
        const personal = account.kind.type === "personal";
        return {
          workspaceId: account._id,
          name: personal ? "Personal library" : team.name,
          personal,
          role: team.role,
          active: team.isActiveTeam,
          isDefault: team.isDefaultTeam,
        };
      }),
    );
    return { ...result, page: page.filter((item) => item !== null) };
  },
});
export const select = mutation({
  args: workspaceArg,
  handler: async (ctx, { workspaceId }) => {
    const account = await ctx.db.get("workspaceAccounts", workspaceId);
    if (!account) throw new ConvexError("Workspace unavailable.");
    const { actorId, slug } = await authorize(ctx, account, await actor(ctx));
    await teams.setActiveTeam(ctx, actorId, slug);
  },
});
export const setDefault = mutation({
  args: workspaceArg,
  handler: async (ctx, { workspaceId }) => {
    const active = await requireWorkspace(ctx);
    if (active.workspaceId !== workspaceId)
      throw new ConvexError("Workspace changed.");
    await teams.setDefaultTeam(ctx, active.actorId, active.teamId);
  },
});
const limiter = new RateLimiter(components.rateLimiter, {
  createWorkspace: {
    kind: "token bucket",
    period: HOUR,
    rate: 10,
    capacity: 5,
  },
});
function workspaceName(value: string) {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > 64 || name.toLowerCase() === "personal library")
    throw new ConvexError(
      "Choose a different workspace name of up to 64 characters.",
    );
  return name;
}
export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const { actorId } = await ensureWorkspace(ctx);
    await limiter.limit(ctx, "createWorkspace", { key: actorId, throws: true });
    const team = await teams.createTeam(ctx, actorId, workspaceName(name));
    return ctx.db.insert("workspaceAccounts", {
      kind: { type: "shared" },
      createdBy: actorId,
      teamPublicId: team.teamPublicId,
    });
  },
});
export const rename = mutation({
  args: { ...workspaceArg, name: v.string() },
  handler: async (ctx, { workspaceId, name }) => {
    const { actorId, slug } = await sharedAccess(ctx, workspaceId, "admin");
    await teams.updateTeamProfile(ctx, {
      userId: actorId,
      teamSlug: slug,
      slug,
      name: workspaceName(name),
    });
  },
});
export const members = query({
  args: { ...workspaceArg, paginationOpts: paginationOptsValidator },
  handler: async (ctx, { workspaceId, paginationOpts }) => {
    const current = await currentWorkspace(ctx);
    if (!current || current.workspaceId !== workspaceId || current.personal)
      return { page: [], isDone: true, continueCursor: "" };
    const { actorId, role, slug } = current;
    const result = await teams.listMembers(ctx, actorId, slug, paginationOpts);
    if (!result) throw new ConvexError("Workspace unavailable.");
    const page = await Promise.all(
      result.page.map(async (member) => {
        const profile = await collaborator(ctx, member.userId);
        return {
          ...member,
          self: member.userId === actorId,
          name: profile?.name ?? "Book creator",
          email: role !== "member" ? profile?.email : undefined,
        };
      }),
    );
    return { ...result, page };
  },
});
const target = { ...workspaceArg, targetUserId: v.string() };
export const changeRole = mutation({
  args: { ...target, role },
  handler: async (ctx, { workspaceId, targetUserId, role }) => {
    const { actorId, slug } = await sharedAccess(ctx, workspaceId, "owner");
    if (targetUserId === actorId)
      throw new ConvexError("Transfer ownership first.");
    await teams.updateMemberRole(ctx, {
      userId: actorId,
      teamSlug: slug,
      targetUserId,
      role,
    });
  },
});
export const removeMember = mutation({
  args: target,
  handler: async (ctx, { workspaceId, targetUserId }) => {
    const { actorId, slug, role } = await sharedAccess(
      ctx,
      workspaceId,
      "admin",
    );
    const member = await teams.getTeamBySlug(ctx, targetUserId, slug);
    if (
      !member ||
      member.role === "owner" ||
      (role === "admin" && member.role !== "member")
    )
      throw new ConvexError("You cannot remove this person.");
    await teams.removeMember(ctx, {
      userId: actorId,
      teamSlug: slug,
      targetUserId,
    });
  },
});
export const transfer = mutation({
  args: target,
  handler: async (ctx, { workspaceId, targetUserId }) => {
    const { actorId, slug } = await sharedAccess(ctx, workspaceId, "owner");
    if (targetUserId === actorId || (await deleted(ctx, targetUserId)))
      throw new ConvexError("Choose another active member.");
    await teams.transferOwnership(ctx, {
      userId: actorId,
      teamSlug: slug,
      targetUserId,
    });
  },
});
export const leave = mutation({
  args: workspaceArg,
  handler: async (ctx, { workspaceId }) => {
    const { actorId, slug, role } = await sharedAccess(
      ctx,
      workspaceId,
      "member",
    );
    if (role === "owner")
      throw new ConvexError("Transfer ownership before leaving.");
    await teams.leaveTeam(ctx, actorId, slug);
  },
});
async function close(
  ctx: MutationCtx,
  userId: string,
  account: Doc<"workspaceAccounts">,
) {
  await teams.deleteTeam(ctx, userId, account.teamPublicId);
  await ctx.db.delete("workspaceAccounts", account._id);
  await ctx.scheduler.runAfter(0, internal.assets.closeWorkspace, {
    workspaceId: account._id,
    cursor: null,
  });
}
export const remove = mutation({
  args: { ...workspaceArg, confirmation: v.string() },
  handler: async (ctx, { workspaceId, confirmation }) => {
    const { actorId, name } = await sharedAccess(ctx, workspaceId, "owner");
    const account = await ctx.db.get("workspaceAccounts", workspaceId);
    if (!account || name !== confirmation)
      throw new ConvexError("Enter the workspace name to confirm.");
    const order = await ctx.db
      .query("orders")
      .withIndex("by_workspaceId_status", (q) =>
        q.eq("workspaceId", workspaceId).eq("status", "pending"),
      )
      .first();
    if (order)
      throw new ConvexError(
        "Finish or cancel the open checkout in this workspace before closing it.",
      );
    await close(ctx, actorId, account);
  },
});

// Clerk can delete an owner outside the app. Preserve each shared library for
// its longest-standing active admin, then its longest-standing active member.
export const resolveOwnership = internalMutation({
  args: { userId: v.string(), cursor: v.union(v.null(), v.string()) },
  handler: async (ctx, { userId, cursor }) => {
    const owned = await teams.listOwnedTeams(ctx, userId, {
      numItems: 1,
      cursor,
    });
    const team = owned.page[0];
    if (team && !team.personal) {
      const account = await accountForTeam(ctx, team.teamPublicId);
      if (!account) throw Error("Missing shared workspace");
      let next: string | null = null;
      let fallback: string | undefined;
      let admin: string | undefined;
      do {
        const batch = await teams.listMembers(ctx, userId, team.slug, {
          numItems: 100,
          cursor: next,
        });
        if (!batch) throw Error("Missing membership");
        for (const member of batch.page) {
          if (member.role === "owner" || (await deleted(ctx, member.userId)))
            continue;
          if (member.role === "admin") {
            admin = member.userId;
            break;
          }
          fallback ??= member.userId;
        }
        next = batch.isDone ? null : batch.continueCursor;
      } while (next && !admin);
      const successor = admin ?? fallback;
      if (successor)
        await teams.transferOwnership(ctx, {
          userId,
          teamSlug: team.slug,
          targetUserId: successor,
        });
      else await close(ctx, userId, account);
    }
    if (!owned.isDone)
      await ctx.scheduler.runAfter(0, internal.workspaces.resolveOwnership, {
        userId,
        cursor: owned.continueCursor,
      });
    else
      await ctx.scheduler.runAfter(0, internal.workspaces.detachMemberships, {
        userId,
      });
  },
});
