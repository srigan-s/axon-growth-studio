"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type ReactNode, useMemo } from "react";
import { localAuth } from "../_lib/authMode";
import { Notice } from "./ui";

const localSession = {
  isLoading: false,
  isAuthenticated: true,
  fetchAccessToken: async () => {
    const res = await fetch("/api/local-token", { cache: "no-store" });
    return res.ok ? ((await res.json()) as { token: string }).token : null;
  },
};
const useLocalAuth = () => localSession;

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  const client = useMemo(() => (url ? new ConvexReactClient(url) : null), [url]);
  if (!client) {
    return (
      <div className="center-page">
        <Notice tone="error" title="Backend not configured">
          NEXT_PUBLIC_CONVEX_URL is not set. Run npm run setup, then restart the app.
        </Notice>
      </div>
    );
  }
  if (localAuth)
    return (
      <ConvexProviderWithAuth client={client} useAuth={useLocalAuth}>
        {children}
      </ConvexProviderWithAuth>
    );
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}
