import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { type NextFetchEvent, type NextRequest, NextResponse } from "next/server";
import { localAuth } from "./app/_lib/authMode";

/**
 * Everything except the landing and sign-in pages needs a Clerk session. This only avoids rendering the
 * app for signed-out visitors; Convex does the real check of token, membership and role on every call.
 * A customer's feedback page has no account. Convex checks the private token in its address instead.
 * Local mode (development builds only) has no Clerk, so requests pass through to that same check.
 */
const isPublic = createRouteMatcher(["/", "/sign-in(.*)", "/feedback/(.*)"]);

const clerk = clerkMiddleware(
  async (auth, req) => {
    if (!isPublic(req)) await auth.protect();
  },
  { signInUrl: "/sign-in" },
);

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  return localAuth ? NextResponse.next() : clerk(req, event);
}

export const config = {
  matcher: ["/((?!_next|health|.*\\..*).*)", "/(api|trpc)(.*)"],
};
