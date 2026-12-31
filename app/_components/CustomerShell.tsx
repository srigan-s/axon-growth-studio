"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { ConvexError } from "convex/values";
import { type ReactNode, useMemo } from "react";
import { convexUrl } from "../_lib/address";
import { Notice, Spinner } from "./ui";

export const problemOf = (e: unknown) =>
  e instanceof ConvexError && typeof (e.data as { message?: unknown })?.message === "string"
    ? (e.data as { message: string }).message
    : "That didn't save. Check your connection and try again.";

/** Around every page a customer opens. No account and no menu, so nothing here may import the signed-in app. */
export function CustomerShell({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const url = convexUrl();
  const client = useMemo(() => (url ? new ConvexReactClient(url) : null), [url]);
  return (
    <main className={`told-page ${className}`}>
      {client ? (
        <ConvexProvider client={client}>{children}</ConvexProvider>
      ) : (
        <Notice tone="error" title="This page can't reach its server right now" />
      )}
    </main>
  );
}

export const Opening = () => (
  <div className="told-wait">
    <Spinner /> Opening your page…
  </div>
);

export const NotOpen = () => (
  <>
    <h1>This page isn't open</h1>
    <p className="told-lead">
      The link may be old, or the page was closed. Ask whoever sent it to you for a new one.
    </p>
  </>
);

export const Foot = ({ children }: { children?: ReactNode }) => (
  <footer className="muted small">
    Only people with this link can open it. {children} Made with an independent demonstration, not a
    Mirror Physics product.
  </footer>
);
