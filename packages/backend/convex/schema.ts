import { vEventId, vWorkflowId } from "@convex-dev/workflow";
import type { WorldId } from "@embota/worlds";
import { defineSchema, defineTable } from "convex/server";
import { type Validator, v } from "convex/values";

const s = v.string(),
  n = v.number(),
  b = v.boolean(),
  strs = v.array(s);
export const bookScope = {
  workspaceId: v.id("workspaceAccounts"),
  bookId: v.id("books"),
};
export const workflowScope = { ...bookScope, actorId: s };
const authored = { ...bookScope, createdBy: s };
export const tier = v.union(v.literal("draft"), v.literal("final"));
export const pageArgs = {
  pageId: v.id("pages"),
  tier,
  instruction: v.optional(s),
  useDraft: v.optional(b),
};
export const storyPicture = v.union(
  v.object({ kind: v.literal("sheet"), round: n }),
  v.object({
    kind: v.literal("cover"),
    correction: v.optional(s),
    sourceCoverKey: v.optional(s),
  }),
  v.object({ kind: v.literal("page"), ...pageArgs }),
);
// The tasks that wait for a place in the picture line, from every world.
export const pictureTask = v.union(
  ...storyPicture.members,
  v.object({
    kind: v.literal("science"),
    picture: s,
    round: n,
    // The parent asked for a new picture. The note says what must change.
    asked: v.optional(b),
    note: v.optional(s),
  }),
);
export const format = v.union(v.literal("digital"), v.literal("print"));
export const brief = {
  composition: v.optional(
    v.union(
      v.literal("auto"),
      v.literal("full-page"),
      v.literal("mixed"),
      v.literal("comic"),
    ),
  ),
  userPrompt: s,
  keepNarration: b,
  ageGroup: n,
  language: s,
  targetPageCount: n,
  aspectRatio: v.union(
    v.literal("landscape"),
    v.literal("portrait"),
    v.literal("square"),
  ),
  artStylePreset: s,
};
export const styleSheet = v.object({
  artStyle: s,
  mood: s,
  palette: strs,
  hexPalette: strs,
  world: s,
  renderingNotes: s,
});
export const coverSpec = v.object({ title: s, subtitle: s, imageryPrompt: s });
export const character = {
  slug: s,
  name: s,
  role: v.union(
    v.literal("protagonist"),
    v.literal("supporting"),
    v.literal("antagonist"),
  ),
  description: s,
};
export const panel = v.object({
  vignetteId: s,
  speaker: v.union(s, v.null()),
  bubbleText: s,
  narrationGoal: s,
  imageryPrompt: s,
  charactersPresent: strs,
  bubblePosition: v.union(
    v.null(),
    v.literal("left"),
    v.literal("center"),
    v.literal("right"),
  ),
});
export const scene = {
  pageNumber: n,
  layout: v.union(
    v.literal("single"),
    v.literal("split-horizontal"),
    v.literal("split-vertical"),
    v.literal("three-panel"),
    v.literal("wide-top"),
    v.literal("wide-bottom"),
    v.literal("grid-four"),
  ),
  vignettes: v.array(panel),
};
export const usage = {
  model: s,
  inputTokens: n,
  outputTokens: n,
  imageCount: n,
  costMicros: n,
};
export const activity = v.union(
  v.literal("narrate"),
  v.literal("edit"),
  v.literal("readThrough"),
  v.literal("design"),
  v.literal("sheet"),
  v.literal("storyboard"),
  v.literal("review"),
  v.literal("translate"),
  v.literal("cover"),
  v.literal("coverQA"),
  v.literal("pageEdit"),
  v.literal("pageCheck"),
);
export const status = v.union(
  v.literal("draft"),
  v.literal("plan_ready"),
  v.literal("preview_ready"),
  v.literal("generating_bible"),
  v.literal("awaiting_character_approval"),
  v.literal("generating_storyboard"),
  v.literal("awaiting_storyboard_approval"),
  v.literal("generating_drafts"),
  v.literal("reviewing_drafts"),
  v.literal("generating_finals"),
  // Science books only.
  v.literal("writing"),
  v.literal("painting"),
  v.literal("exporting_pdf"),
  v.literal("ready"),
  v.literal("failed"),
  v.literal("deleting"),
);
// A picture that stopped a book. The author can change it before trying again.
export const failedPicture = v.union(
  v.object({ kind: v.literal("sheet") }),
  v.object({ kind: v.literal("cover") }),
  v.object({ kind: v.literal("page"), pageId: v.id("pages") }),
);
export const plan = v.union(
  v.literal("mini"),
  v.literal("plus"),
  v.literal("pro"),
  v.literal("redraws_5"),
  v.literal("redraws_15"),
  v.literal("redraws_40"),
  v.literal("language"),
  v.literal("storybook"),
  v.literal("studio"),
  v.literal("upgrade"),
  v.literal("redraws"),
);
export const purchase = {
  bookId: v.optional(v.id("books")),
  plan,
  locale: v.optional(v.union(v.literal("es"), v.literal("en"))),
  targetLanguage: v.optional(s),
};
// Keep in step with the list in the worlds package.
export const world = v.union(
  v.literal("stories"),
  v.literal("science"),
) satisfies Validator<WorldId, "required", never>;
// A name printed on a science picture. The numbers go from 0 to 1.
export const label = v.object({
  word: s,
  x: n,
  y: n,
  under: v.optional(b),
  above: v.optional(n),
});
export const fault = v.object({ text: s, weight: n });
export const editors = v.union(v.literal("everyone"), v.array(s));
export default defineSchema({
  trials: defineTable({ actorId: s, bookId: v.id("books") }).index("by_actor", [
    "actorId",
  ]),
  orders: defineTable({
    locale: purchase.locale,
    readyEmail: v.optional(
      v.union(
        v.literal("queued"),
        v.literal("sent"),
        v.literal("test"),
        v.literal("failed"),
      ),
    ),
    ...workflowScope,
    bookId: v.optional(v.id("books")),
    targetLanguage: v.optional(s),
    translatedBookId: v.optional(v.id("books")),
    plan,
    cents: n,
    paidCents: v.optional(n),
    status: v.union(
      v.literal("pending"),
      v.literal("paid"),
      v.literal("expired"),
      // Paid after the book or workspace was deleted. Needs a manual refund.
      v.literal("refund_due"),
    ),
    sessionId: v.optional(s),
  })
    .index("by_buyer_plan_status", ["actorId", "plan", "status"])
    .index("by_book", ["bookId"])
    .index("by_translatedBookId", ["translatedBookId"])
    .index("by_workspaceId_status", ["workspaceId", "status"]),
  workspaceAccounts: defineTable({
    teamPublicId: s,
    kind: v.union(
      v.object({ type: v.literal("personal"), userId: s }),
      v.object({ type: v.literal("shared") }),
    ),
    createdBy: s,
  })
    .index("by_personalOwner", ["kind.userId"])
    .index("by_teamPublicId", ["teamPublicId"]),
  deletedAccounts: defineTable({ userId: s }).index("by_userId", ["userId"]),
  collaborators: defineTable({
    userId: s,
    name: s,
    email: v.optional(s),
  })
    .index("by_userId", ["userId"])
    .index("by_email", ["email"]),
  invitationRoutes: defineTable({
    workspaceId: bookScope.workspaceId,
    inviteId: s,
    tokenDigest: s,
    role: v.union(v.literal("admin"), v.literal("member")),
    invitedBy: s,
    expiresAt: n,
  })
    .index("by_inviteId", ["inviteId"])
    .index("by_tokenDigest", ["tokenDigest"])
    .index("by_expiresAt", ["expiresAt"]),
  settings: defineTable({
    userId: s,
    theme: v.union(v.literal("dark"), v.literal("light"), v.literal("system")),
    updatedAt: n,
  }).index("by_userId", ["userId"]),
  books: defineTable({
    miniDraft: v.optional(b),
    // Books from before the worlds have no value. They are stories.
    world: v.optional(world),
    ...brief,
    workspaceId: bookScope.workspaceId,
    createdBy: s,
    updatedBy: s,
    title: s,
    // Moved from a personal library. Its author controls it.
    authorOnly: v.optional(b),
    // The members who can also edit a moved book.
    editors: v.optional(editors),
    // Copies in other libraries that a scheduled job deletes after a move.
    leftovers: v.optional(
      v.object({
        job: v.id("_scheduled_functions"),
        workspaceIds: v.array(bookScope.workspaceId),
      }),
    ),
    narration: v.optional(s),
    firstDraft: v.optional(s),
    sheetNeedsUpdate: v.optional(b),
    sampleRedrawn: v.optional(b),
    testSampleRedraws: v.optional(n),
    styleSheet: v.optional(styleSheet),
    coverSpec: v.optional(coverSpec),
    sheetVersion: n,
    coverKey: v.optional(s),
    coverVersion: v.optional(n),
    coverIssues: v.optional(strs),
    status,
    activity: v.optional(activity),
    activeWorkflowId: v.optional(vWorkflowId),
    errorMessage: v.optional(s),
    failedStatus: v.optional(status),
    failedPictures: v.optional(v.array(failedPicture)),
    totalCostMicros: n,
    createdAt: n,
    updatedAt: n,
    revision: n,
    reviewStoryboard: b,
    draftTitle: v.optional(s),
    pagePlan: v.optional(v.array(v.object({ caption: s, scene: s }))),
    edition: v.optional(
      v.union(
        v.literal("mini"),
        v.literal("plus"),
        v.literal("pro"),
        v.literal("unpaid"),
        v.literal("preview"),
        v.literal("storybook"),
        v.literal("studio"),
      ),
    ),
    redraws: v.optional(n),
    pendingRedraw: v.optional(b),
    packChargeId: v.optional(s),
    pendingOrder: v.optional(v.id("orders")),
    sourceBookId: v.optional(v.id("books")),
    copyingFrom: v.optional(v.object(bookScope)),
  })
    .index("by_workspaceId_updatedAt", ["workspaceId", "updatedAt"])
    .index("by_status", ["status"])
    .index("by_sourceBookId", ["sourceBookId"]),
  characters: defineTable({
    ...authored,
    ...character,
    artNote: v.optional(s),
    referencePhotoKey: v.optional(s),
    sheetImageKey: v.optional(s),
    sheetVersion: n,
    approved: b,
    updatedAt: n,
  }).index("by_bookId", ["bookId"]),
  pages: defineTable({
    ...authored,
    ...scene,
    versionCount: n,
    activeVersionId: v.optional(v.id("pageVersions")),
    status: v.union(
      v.literal("pending"),
      v.literal("generating"),
      v.literal("qa_flagged"),
      v.literal("ready"),
      v.literal("failed"),
    ),
    updatedAt: n,
  })
    .index("by_bookId", ["bookId"])
    .index("by_bookId_pageNumber", ["bookId", "pageNumber"]),
  pageVersions: defineTable({
    ...authored,
    pageId: v.id("pages"),
    versionNumber: n,
    tier,
    kind: v.union(v.literal("generate"), v.literal("edit")),
    model: s,
    promptUsed: s,
    editInstruction: v.optional(s),
    referenceKeys: strs,
    imageKey: s,
    width: n,
    height: n,
    costMicros: n,
    qaPassed: v.optional(b),
    qaSkipped: v.optional(b),
    qaIssues: strs,
    // Panels whose caption is at the bottom, because it hides a face at the top.
    lowCaptions: v.optional(v.array(n)),
    createdAt: n,
  })
    .index("by_pageId", ["pageId"])
    .index("by_bookId", ["bookId"]),
  bookExports: defineTable({
    ...authored,
    versionNumber: n,
    revision: n,
    format,
    status: v.union(
      v.literal("pending"),
      v.literal("rendering"),
      v.literal("ready"),
      v.literal("failed"),
    ),
    pdfKey: v.optional(s),
    pageCount: n,
    fileSizeBytes: v.optional(n),
    errorMessage: v.optional(s),
    createdAt: n,
  }).index("by_bookId", ["bookId"]),
  // What each step of a science book wrote. Only the science engine reads it.
  scienceNotes: defineTable({ ...authored, name: s, value: v.any() })
    .index("by_bookId", ["bookId"])
    .index("by_bookId_name", ["bookId", "name"]),
  sciencePictures: defineTable({
    ...authored,
    workflowId: vWorkflowId,
    picture: s,
    round: n,
    key: s,
    // Not set until the reviewer has seen the picture.
    faults: v.optional(v.array(fault)),
    corrections: v.optional(strs),
    // When the parent chose this picture. The last choice wins.
    picked: v.optional(n),
  })
    .index("by_bookId", ["bookId"])
    .index("by_bookId_picture", ["bookId", "picture"]),
  sciencePages: defineTable({
    ...authored,
    page: n,
    key: s,
    labels: v.array(label),
    // What the last reader still doubts. The parent decides.
    problems: strs,
    sources: v.array(v.id("sciencePictures")),
  })
    .index("by_bookId", ["bookId"])
    .index("by_bookId_page", ["bookId", "page"]),
  // One line per image model, shared by all books.
  pictureLines: defineTable({
    tier,
    // Refusals since the last finished picture.
    refusals: n,
    refusedSince: n,
    pausedUntil: n,
  }).index("by_tier", ["tier"]),
  pictures: defineTable({
    ...workflowScope,
    workflowId: vWorkflowId,
    operation: s,
    task: pictureTask,
    eventId: vEventId(),
    tier,
    failures: n,
    refused: b,
    // Not set while the picture waits.
    startedAt: v.optional(n),
  })
    .index("by_bookId", ["bookId"])
    .index("by_tier_startedAt", ["tier", "startedAt"]),
  usageEvents: defineTable({
    ...workflowScope,
    ...usage,
    stage: s,
    operation: s,
    createdAt: n,
  })
    .index("by_bookId", ["bookId"])
    .index("by_operation", ["bookId", "operation"])
    .index("by_workspaceId_createdAt", ["workspaceId", "createdAt"]),
});
