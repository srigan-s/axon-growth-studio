import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/**
 * Edge gate: everything except sign-in requires a Clerk session. This is a convenience (it avoids
 * rendering the app shell for signed-out users); the real authorization is in Convex, which checks
 * the token, workspace membership and role on every function.
 * /health and /dev-preview carry no Clerk: /dev-preview returns 404 in production builds.
 */
const isPublic = createRouteMatcher(["/", "/sign-in(.*)"]);

export default clerkMiddleware(
  async (auth, req) => {
    if (!isPublic(req)) await auth.protect();
  },
  { signInUrl: "/sign-in" },
);

export const config = {
  matcher: ["/((?!_next|health|dev-preview|.*\\..*).*)", "/(api|trpc)(.*)"],
};
