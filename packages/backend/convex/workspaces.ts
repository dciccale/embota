import { TeamsClient } from "@clipin/convex-teams";
import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { type WorldId, worldOf } from "@embota/worlds";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { libraryLimits, packs } from "../catalog";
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

// Check the live membership. Returns null when this person cannot open it.
async function access(
  ctx: QueryCtx,
  account: Doc<"workspaceAccounts"> | null,
  actorId: string,
) {
  if (!account) return null;
  const personal = account.kind.type === "personal";
  const team = await teams.getTeamState(ctx, account.teamPublicId);
  if (
    team?.status !== "active" ||
    (account.kind.type === "personal" &&
      (account.kind.userId !== actorId || team.ownerUserId !== actorId))
  )
    return null;
  const member = await teams.getTeamBySlug(ctx, actorId, team.teamSlug);
  if (
    member?.teamPublicId !== account.teamPublicId ||
    (personal && member.role !== "owner") ||
    !member.access.canWrite
  )
    return null;
  return {
    workspaceId: account._id,
    actorId,
    role: member.role,
    name: member.name,
    personal,
    slug: member.slug,
  };
}

export async function workspaceAccess(
  ctx: QueryCtx,
  id: Id<"workspaceAccounts">,
) {
  const actorId = await actor(ctx);
  return access(ctx, await ctx.db.get("workspaceAccounts", id), actorId);
}

export async function requireWorkspace(
  ctx: QueryCtx,
  id: Id<"workspaceAccounts">,
) {
  const found = await workspaceAccess(ctx, id);
  if (!found) throw new ConvexError("Library unavailable.");
  return found;
}

// A book link works from any library, so the book decides which one to check.
export async function bookAccess(ctx: QueryCtx, bookId: Id<"books">) {
  const actorId = await actor(ctx);
  const book = await ctx.db.get("books", bookId);
  if (!book) return null;
  const account = await ctx.db.get("workspaceAccounts", book.workspaceId);
  const found = await access(ctx, account, actorId);
  return found && { ...found, book };
}

export async function requireBook(ctx: QueryCtx, bookId: Id<"books">) {
  const found = await bookAccess(ctx, bookId);
  if (!found) throw new ConvexError("Book unavailable.");
  return found;
}

type Member = { actorId: string; role: string; slug: string };
type Moved = Pick<Doc<"books">, "authorOnly" | "editors" | "createdBy">;

// The author controls a book that moved from a personal library. The library
// owner takes over when the author no longer belongs to the library.
export async function controls(
  ctx: QueryCtx,
  { actorId, role, slug }: Member,
  { createdBy }: Pick<Moved, "createdBy">,
) {
  return (
    createdBy === actorId ||
    (role === "owner" && !(await teams.getTeamBySlug(ctx, createdBy, slug)))
  );
}

export async function canEdit(ctx: QueryCtx, member: Member, book: Moved) {
  return (
    !book.authorOnly ||
    book.editors === "everyone" ||
    !!book.editors?.includes(member.actorId) ||
    controls(ctx, member, book)
  );
}

// Editors of a moved book cannot delete it, even when they manage the library.
export async function canDelete(ctx: QueryCtx, member: Member, book: Moved) {
  return book.authorOnly
    ? controls(ctx, member, book)
    : member.role !== "member" || book.createdBy === member.actorId;
}

// Each world changes only its own books.
export async function requireEdit(
  ctx: QueryCtx,
  bookId: Id<"books">,
  world: WorldId | "any" = "stories",
) {
  const found = await requireBook(ctx, bookId);
  if (world !== "any" && worldOf(found.book) !== world)
    throw new ConvexError("This book can’t be changed here.");
  if (!(await canEdit(ctx, found, found.book)))
    throw new ConvexError("Ask the author for permission to edit this book.");
  return found;
}

// What the studio shows about a library.
export function summary({
  workspaceId,
  slug,
  name,
  role,
  personal,
}: Pick<
  NonNullable<Awaited<ReturnType<typeof access>>>,
  "workspaceId" | "slug" | "name" | "role" | "personal"
>) {
  return {
    workspaceId,
    slug,
    name: personal ? "Personal library" : name,
    role,
    personal,
  };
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
      throw new ConvexError("Could not open your personal library.");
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
  if (existing) return requireWorkspace(ctx, existing._id);

  // The selected/default team can be shared. Only bind a personal team here.
  await teams.ensurePersonalTeam(ctx, { userId, name: "Personal library" });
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
  const current = await requireWorkspace(ctx, id);
  if (
    current.personal ||
    (level === "owner" && current.role !== "owner") ||
    (level === "admin" && current.role === "member")
  )
    throw new ConvexError("You cannot make that change in this library.");
  return current;
}
// People and open invitations use the places of a library. Managers only.
export async function places(
  ctx: QueryCtx,
  { actorId, slug }: { actorId: string; slug: string },
) {
  const first = { numItems: 100, cursor: null };
  const members = await teams.listMembers(ctx, actorId, slug, first);
  const invites = await teams.listPendingInvites(ctx, actorId, slug, first);
  return {
    members: members?.page.length ?? 0,
    invites: invites.page.filter((i) => i.expiresAt > Date.now()),
  };
}
// The library opened last. Only the studio entry page and the website use it.
export const current = query({
  args: {},
  handler: async (ctx) => {
    const actorId = await actor(ctx);
    const last = await teams.getActiveTeam(ctx, actorId);
    const found =
      (last &&
        (await access(
          ctx,
          await accountForTeam(ctx, last.teamPublicId),
          actorId,
        ))) ??
      (await access(ctx, await personalAccount(ctx, actorId), actorId));
    return found && summary(found);
  },
});
export const get = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const actorId = await actor(ctx);
    const team = await teams.getTeamBySlug(ctx, actorId, slug);
    const found =
      team &&
      (await access(
        ctx,
        await accountForTeam(ctx, team.teamPublicId),
        actorId,
      ));
    return found && summary(found);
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
        return summary({
          workspaceId: account._id,
          slug: team.slug,
          name: team.name,
          role: team.role,
          personal: account.kind.type === "personal",
        });
      }),
    );
    return { ...result, page: page.filter((item) => item !== null) };
  },
});
// Remember which library to open next time. This never grants access.
export const select = mutation({
  args: workspaceArg,
  handler: async (ctx, { workspaceId }) => {
    const { actorId, slug } = await requireWorkspace(ctx, workspaceId);
    await teams.setActiveTeam(ctx, actorId, slug);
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
      "Choose a different library name of up to 64 characters.",
    );
  return name;
}
// Libraries over the limit stay open. Only new ones stop.
async function checkOwned(ctx: QueryCtx, userId: string, message: string) {
  let count = 0;
  let cursor: string | null = null;
  for (;;) {
    const owned = await teams.listOwnedTeams(ctx, userId, {
      numItems: 100,
      cursor,
    });
    count += owned.page.filter((team) => !team.personal).length;
    if (count >= libraryLimits.owned) throw new ConvexError(message);
    if (owned.isDone) return;
    cursor = owned.continueCursor;
  }
}
export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const { actorId } = await ensureWorkspace(ctx);
    await limiter.limit(ctx, "createWorkspace", { key: actorId, throws: true });
    await checkOwned(
      ctx,
      actorId,
      `You can own up to ${libraryLimits.owned} shared libraries.`,
    );
    const team = await teams.createTeam(ctx, actorId, workspaceName(name));
    const workspaceId = await ctx.db.insert("workspaceAccounts", {
      kind: { type: "shared" },
      createdBy: actorId,
      teamPublicId: team.teamPublicId,
    });
    return { workspaceId, slug: team.teamSlug };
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
    const current = await workspaceAccess(ctx, workspaceId);
    if (!current || current.personal)
      return { page: [], isDone: true, continueCursor: "" };
    const { actorId, role, slug } = current;
    const result = await teams.listMembers(ctx, actorId, slug, paginationOpts);
    if (!result) throw new ConvexError("Library unavailable.");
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
    await checkOwned(
      ctx,
      targetUserId,
      `This person already owns ${libraryLimits.owned} shared libraries.`,
    );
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
      throw new ConvexError("Enter the library name to confirm.");
    const order = await ctx.db
      .query("orders")
      .withIndex("by_workspaceId_status", (q) =>
        q.eq("workspaceId", workspaceId).eq("status", "pending"),
      )
      .first();
    if (order)
      throw new ConvexError(
        "Finish or cancel the open checkout in this library before closing it.",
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
