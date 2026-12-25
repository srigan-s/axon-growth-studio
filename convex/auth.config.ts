import type { AuthConfig } from "convex/server";
import { LOCAL_AUDIENCE, LOCAL_ISSUER } from "../domain/localAuth";

/**
 * Clerk is the identity provider for any shared deployment (CLERK_JWT_ISSUER_DOMAIN is its Frontend API
 * URL). LOCAL_AUTH_JWKS is set only by `scripts/setup.mjs`, which refuses any deployment that isn't on
 * this machine. With neither set, no token is accepted and every call is rejected.
 */
const clerk = process.env.CLERK_JWT_ISSUER_DOMAIN;
const localJwks = process.env.LOCAL_AUTH_JWKS;

const providers: AuthConfig["providers"] = [];
if (clerk && clerk !== "unset") providers.push({ domain: clerk, applicationID: "convex" });
if (localJwks && localJwks !== "unset")
  providers.push({
    type: "customJwt",
    issuer: LOCAL_ISSUER,
    jwks: localJwks,
    algorithm: "ES256",
    applicationID: LOCAL_AUDIENCE,
  });

export default { providers } satisfies AuthConfig;
