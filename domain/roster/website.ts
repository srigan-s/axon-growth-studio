/**
 * The roster website field is free text: roughly 90% carry a scheme and the rest are bare hosts.
 * Returns a safe http(s) link or null. Never fetched by the foundation; display only.
 */
const BARE_HOST = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?:\/\S*)?$/;

export type WebsiteCheck = { ok: true; link: string } | { ok: false; reason: string };

export function checkWebsite(raw: string): WebsiteCheck {
  const text = raw.trim();
  if (/\s/.test(text)) return { ok: false, reason: "website_contains_whitespace" };
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(text);
  if (scheme && /^[A-Za-z0-9.-]+:\d+/.test(text) === false) {
    const name = (scheme[1] ?? "").toLowerCase();
    if (name !== "http" && name !== "https")
      return { ok: false, reason: "website_scheme_not_allowed" };
    try {
      const url = new URL(text);
      if (!url.hostname.includes(".")) return { ok: false, reason: "website_invalid_host" };
      return { ok: true, link: url.toString() };
    } catch {
      return { ok: false, reason: "website_unparseable" };
    }
  }
  if (!BARE_HOST.test(text) || !text.split("/")[0]?.includes(".")) {
    return { ok: false, reason: "website_unparseable" };
  }
  return { ok: true, link: `https://${text}` };
}
