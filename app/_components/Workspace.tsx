"use client";

import { UserButton, useAuth } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { UserRound } from "lucide-react";
import { createContext, type ReactNode, useContext, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Shell } from "./Shell";
import { Notice } from "./ui";

export type WorkspaceInfo = {
  workspaceId: Id<"workspaces">;
  name: string;
  roles: string[];
  isAdmin: boolean;
};

const Ctx = createContext<WorkspaceInfo | null>(null);

export function useWorkspace(): WorkspaceInfo {
  const ws = useContext(Ctx);
  if (!ws) throw new Error("useWorkspace must be used inside WorkspaceGate");
  return ws;
}

export const errorMessage = (e: unknown): string =>
  e instanceof ConvexError && typeof e.data === "object" && e.data && "message" in e.data
    ? String((e.data as { message: unknown }).message)
    : "Something went wrong. Try again.";

const Centered = ({ children }: { children: ReactNode }) => (
  <div className="center-page">{children}</div>
);

/** Resolves the caller's workspace from the backend; shows onboarding when they have none. */
export function WorkspaceGate({ children }: { children: ReactNode }) {
  const mine = useQuery(api.memberships.mine);
  if (mine === undefined) {
    return (
      <Centered>
        <p className="muted" role="status">
          Loading your workspace…
        </p>
      </Centered>
    );
  }
  const first = mine[0];
  if (!first) {
    return (
      <Centered>
        <Onboarding />
      </Centered>
    );
  }
  const info: WorkspaceInfo = {
    workspaceId: first.workspaceId,
    name: first.name,
    roles: first.roles,
    isAdmin: first.roles.includes("admin"),
  };
  return (
    <Ctx.Provider value={info}>
      <Shell
        base=""
        workspaceName={info.name}
        userSlot={
          <div className="user-slot">
            <span className="generic-user-button">
              <UserButton appearance={{ elements: { avatarBox: "generic-user-avatar" } }} />
              <UserRound size={17} aria-hidden="true" />
            </span>
            <span className="roles">{info.roles.join(", ")}</span>
          </div>
        }
      >
        {children}
      </Shell>
    </Ctx.Provider>
  );
}

function Onboarding() {
  const claim = useQuery(api.bootstrap.claimStatus);
  const me = useQuery(api.memberships.whoami);
  const claimFirstAdmin = useMutation(api.bootstrap.claimFirstAdmin);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (claim?.canClaim) {
    return (
      <div className="auth-card">
        <h1>Set up your workspace</h1>
        <p className="page-sub">
          Your account is the designated administrator. This creates the workspace and makes you its
          first admin. It can only be done once.
        </p>
        {error ? (
          <Notice tone="error" title="Could not create the workspace">
            {error}
          </Notice>
        ) : null}
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await claimFirstAdmin({});
            } catch (e) {
              setError(errorMessage(e));
              setBusy(false);
            }
          }}
        >
          {busy ? "Creating…" : "Create workspace"}
        </button>
      </div>
    );
  }
  return (
    <div className="auth-card">
      <h1>No workspace access yet</h1>
      <p className="page-sub">
        You are signed in, but this account is not a member of a workspace. Ask an administrator to
        add you.
      </p>
      <details className="setup">
        <summary>Deployment owner: first-time setup</summary>
        <p>
          Set <code>BOOTSTRAP_ADMIN_EMAIL</code> on the Convex deployment to your own email, then
          reload this page. Or, from the repository:
        </p>
        <pre>
          {`bunx convex run bootstrap:createWorkspaceWithAdmin '{"name":"Growth Studio","adminSubject":"${me?.tokenIdentifier ?? "<your token identifier>"}"}'`}
        </pre>
        <p className="muted">Status: {claim?.reason ?? "checking"}</p>
        {claim?.claims ? (
          <p className="muted">
            Your session token: email {claim.claims.email}
            {claim.claims.emailMatches === null
              ? ""
              : claim.claims.emailMatches
                ? " (matches)"
                : " (differs)"}
            ; email_verified {claim.claims.emailVerified} (raw claim:{" "}
            {claim.claims.rawEmailVerifiedClaim}).
          </p>
        ) : null}
        <p>
          To adopt the existing verification workspace without a verified email claim, run this in
          your own terminal (works only while the workspace has no real member):
        </p>
        <pre>
          {`bunx convex run bootstrap:adoptWorkspaceForSubject '{"adminSubject":"${me?.tokenIdentifier ?? "<your token identifier>"}"}'`}
        </pre>
      </details>
    </div>
  );
}

/** Signed in with Clerk but rejected by Convex: a configuration problem, not a sign-in loop. */
export function BackendRejected() {
  const { isSignedIn, signOut } = useAuth();
  return (
    <Centered>
      <div className="auth-card">
        <Notice
          tone="error"
          title={isSignedIn ? "The backend rejected your session" : "Signed out"}
        >
          {isSignedIn
            ? "Check that the Clerk Convex integration is active and CLERK_JWT_ISSUER_DOMAIN on the Convex deployment matches your Clerk Frontend API URL."
            : "Sign in to continue."}
        </Notice>
        {isSignedIn ? (
          <button type="button" className="btn" onClick={() => signOut()}>
            Sign out
          </button>
        ) : (
          <a className="btn btn-primary" href="/sign-in">
            Sign in
          </a>
        )}
      </div>
    </Centered>
  );
}
