/** Development-only identity. `.invalid` can never resolve, so no real provider can use this issuer. */
export const LOCAL_ISSUER = "https://local.axon-growth-studio.invalid";
export const LOCAL_SUBJECT = "local-operator";
export const LOCAL_AUDIENCE = "convex";

/** The local sign-in route only answers a browser on this machine, on its own origin. */
export function isLoopbackRequest(host: string | null, origin: string | null): boolean {
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  return origin === null || origin === `http://${host}`;
}
