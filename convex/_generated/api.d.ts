/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ai from "../ai.js";
import type * as asks from "../asks.js";
import type * as bootstrap from "../bootstrap.js";
import type * as budget from "../budget.js";
import type * as dashboard from "../dashboard.js";
import type * as demos from "../demos.js";
import type * as feedback from "../feedback.js";
import type * as ingest from "../ingest.js";
import type * as ingestActions from "../ingestActions.js";
import type * as jobReader from "../jobReader.js";
import type * as jobs from "../jobs.js";
import type * as leads from "../leads.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_demos from "../lib/demos.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_evidence from "../lib/evidence.js";
import type * as lib_pilots from "../lib/pilots.js";
import type * as lib_snapshotTypes from "../lib/snapshotTypes.js";
import type * as lib_solutions from "../lib/solutions.js";
import type * as lib_stages from "../lib/stages.js";
import type * as lib_validators from "../lib/validators.js";
import type * as memberships from "../memberships.js";
import type * as organizations from "../organizations.js";
import type * as outreach from "../outreach.js";
import type * as pilots from "../pilots.js";
import type * as research from "../research.js";
import type * as researchActions from "../researchActions.js";
import type * as researchWorkflow from "../researchWorkflow.js";
import type * as settings from "../settings.js";
import type * as strategies from "../strategies.js";
import type * as teams from "../teams.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ai: typeof ai;
  asks: typeof asks;
  bootstrap: typeof bootstrap;
  budget: typeof budget;
  dashboard: typeof dashboard;
  demos: typeof demos;
  feedback: typeof feedback;
  ingest: typeof ingest;
  ingestActions: typeof ingestActions;
  jobReader: typeof jobReader;
  jobs: typeof jobs;
  leads: typeof leads;
  "lib/auth": typeof lib_auth;
  "lib/demos": typeof lib_demos;
  "lib/errors": typeof lib_errors;
  "lib/evidence": typeof lib_evidence;
  "lib/pilots": typeof lib_pilots;
  "lib/snapshotTypes": typeof lib_snapshotTypes;
  "lib/solutions": typeof lib_solutions;
  "lib/stages": typeof lib_stages;
  "lib/validators": typeof lib_validators;
  memberships: typeof memberships;
  organizations: typeof organizations;
  outreach: typeof outreach;
  pilots: typeof pilots;
  research: typeof research;
  researchActions: typeof researchActions;
  researchWorkflow: typeof researchWorkflow;
  settings: typeof settings;
  strategies: typeof strategies;
  teams: typeof teams;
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
  workflow: import("@convex-dev/workflow/_generated/component.js").ComponentApi<"workflow">;
};
