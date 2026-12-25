"use client";

import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import type { ReactNode } from "react";
import { ConvexClientProvider } from "./ConvexClientProvider";
import { BackendRejected, WorkspaceGate } from "./Workspace";

export function ClientGate({ children }: { children: ReactNode }) {
  return (
    <ConvexClientProvider>
      <AuthLoading>
        <div className="center-page">
          <p className="muted" role="status">
            Signing you in…
          </p>
        </div>
      </AuthLoading>
      <Unauthenticated>
        <BackendRejected />
      </Unauthenticated>
      <Authenticated>
        <WorkspaceGate>{children}</WorkspaceGate>
      </Authenticated>
    </ConvexClientProvider>
  );
}
