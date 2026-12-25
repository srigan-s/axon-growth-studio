/** Always false in a production build, whatever the environment says. */
export const localAuth =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_AUTH_MODE === "local";
