/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as assets from "../assets.js";
import type * as billing from "../billing.js";
import type * as books from "../books.js";
import type * as checkout from "../checkout.js";
import type * as crons from "../crons.js";
import type * as delivery from "../delivery.js";
import type * as exports from "../exports.js";
import type * as http from "../http.js";
import type * as invitations from "../invitations.js";
import type * as jobs from "../jobs.js";
import type * as mail from "../mail.js";
import type * as moves from "../moves.js";
import type * as pictures from "../pictures.js";
import type * as redraws from "../redraws.js";
import type * as render from "../render.js";
import type * as science_books from "../science/books.js";
import type * as science_edits from "../science/edits.js";
import type * as science_render from "../science/render.js";
import type * as science_workflow from "../science/workflow.js";
import type * as storage from "../storage.js";
import type * as workspaces from "../workspaces.js";
import type * as worlds from "../worlds.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  assets: typeof assets;
  billing: typeof billing;
  books: typeof books;
  checkout: typeof checkout;
  crons: typeof crons;
  delivery: typeof delivery;
  exports: typeof exports;
  http: typeof http;
  invitations: typeof invitations;
  jobs: typeof jobs;
  mail: typeof mail;
  moves: typeof moves;
  pictures: typeof pictures;
  redraws: typeof redraws;
  render: typeof render;
  "science/books": typeof science_books;
  "science/edits": typeof science_edits;
  "science/render": typeof science_render;
  "science/workflow": typeof science_workflow;
  storage: typeof storage;
  workspaces: typeof workspaces;
  worlds: typeof worlds;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  teams: import("@clipin/convex-teams/_generated/component.js").ComponentApi<"teams">;
  credits: import("@clipin/convex-credits/_generated/component.js").ComponentApi<"credits">;
  stripe: import("@convex-dev/stripe/_generated/component.js").ComponentApi<"stripe">;
  workflow: import("@convex-dev/workflow/_generated/component.js").ComponentApi<"workflow">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
