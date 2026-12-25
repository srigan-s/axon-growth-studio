/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as bootstrap from "../bootstrap.js";
import type * as discovery from "../discovery.js";
import type * as enrichmentRead from "../enrichmentRead.js";
import type * as importWorkflow from "../importWorkflow.js";
import type * as ingestion from "../ingestion.js";
import type * as ingestionActions from "../ingestionActions.js";
import type * as ingestionStore from "../ingestionStore.js";
import type * as leadership from "../leadership.js";
import type * as leadershipActions from "../leadershipActions.js";
import type * as leadershipWorkflow from "../leadershipWorkflow.js";
import type * as lib_anthropicResearch from "../lib/anthropicResearch.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_evaluation from "../lib/evaluation.js";
import type * as lib_fetchBounded from "../lib/fetchBounded.js";
import type * as lib_fixtureProvider from "../lib/fixtureProvider.js";
import type * as lib_orgContext from "../lib/orgContext.js";
import type * as lib_peopleRead from "../lib/peopleRead.js";
import type * as lib_peopleValidators from "../lib/peopleValidators.js";
import type * as lib_review from "../lib/review.js";
import type * as lib_scoredOrgs from "../lib/scoredOrgs.js";
import type * as lib_sixtyfour from "../lib/sixtyfour.js";
import type * as lib_strategy from "../lib/strategy.js";
import type * as lib_validators from "../lib/validators.js";
import type * as lifecycle from "../lifecycle.js";
import type * as memberships from "../memberships.js";
import type * as network from "../network.js";
import type * as notes from "../notes.js";
import type * as organizations from "../organizations.js";
import type * as outreach from "../outreach.js";
import type * as outreachActions from "../outreachActions.js";
import type * as qualificationStrategy from "../qualificationStrategy.js";
import type * as research from "../research.js";
import type * as researchActions from "../researchActions.js";
import type * as researchWorkflow from "../researchWorkflow.js";
import type * as snapshots from "../snapshots.js";
import type * as sources from "../sources.js";
import type * as workspaceViews from "../workspaceViews.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  bootstrap: typeof bootstrap;
  discovery: typeof discovery;
  enrichmentRead: typeof enrichmentRead;
  importWorkflow: typeof importWorkflow;
  ingestion: typeof ingestion;
  ingestionActions: typeof ingestionActions;
  ingestionStore: typeof ingestionStore;
  leadership: typeof leadership;
  leadershipActions: typeof leadershipActions;
  leadershipWorkflow: typeof leadershipWorkflow;
  "lib/anthropicResearch": typeof lib_anthropicResearch;
  "lib/auth": typeof lib_auth;
  "lib/errors": typeof lib_errors;
  "lib/evaluation": typeof lib_evaluation;
  "lib/fetchBounded": typeof lib_fetchBounded;
  "lib/fixtureProvider": typeof lib_fixtureProvider;
  "lib/orgContext": typeof lib_orgContext;
  "lib/peopleRead": typeof lib_peopleRead;
  "lib/peopleValidators": typeof lib_peopleValidators;
  "lib/review": typeof lib_review;
  "lib/scoredOrgs": typeof lib_scoredOrgs;
  "lib/sixtyfour": typeof lib_sixtyfour;
  "lib/strategy": typeof lib_strategy;
  "lib/validators": typeof lib_validators;
  lifecycle: typeof lifecycle;
  memberships: typeof memberships;
  network: typeof network;
  notes: typeof notes;
  organizations: typeof organizations;
  outreach: typeof outreach;
  outreachActions: typeof outreachActions;
  qualificationStrategy: typeof qualificationStrategy;
  research: typeof research;
  researchActions: typeof researchActions;
  researchWorkflow: typeof researchWorkflow;
  snapshots: typeof snapshots;
  sources: typeof sources;
  workspaceViews: typeof workspaceViews;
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
  leadershipWorkflow: import("@convex-dev/workflow/_generated/component.js").ComponentApi<"leadershipWorkflow">;
};
