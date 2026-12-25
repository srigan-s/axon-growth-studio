import type { AuthConfig } from "convex/server";

/**
 * Clerk is the only identity provider. CLERK_JWT_ISSUER_DOMAIN is the Clerk "Frontend API URL"
 * (set it on the Convex deployment, never in the repo). If it is unset no provider is configured and
 * every authenticated call is rejected, which fails closed.
 */
const domain = process.env.CLERK_JWT_ISSUER_DOMAIN;

export default {
  providers: domain ? [{ domain, applicationID: "convex" }] : [],
} satisfies AuthConfig;
