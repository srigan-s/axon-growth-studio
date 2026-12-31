const isHere = (hostname: string) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(hostname);

/** True when the app runs on this computer only, so a link to it opens nowhere else. */
export const onlyHere = () => isHere(window.location.hostname);

/**
 * Where the backend is. On someone's phone "127.0.0.1" means the phone, so a page opened from another device
 * asks the computer it came from, and `scripts/phone.mjs` passes that on.
 */
export function convexUrl(): string | undefined {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url || typeof window === "undefined" || onlyHere()) return url;
  return isHere(new URL(url).hostname) ? window.location.origin : url;
}
