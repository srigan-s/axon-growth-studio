import type { SourceKind } from "./types";

const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "edu", "ac"]);

/** Registrable domain by suffix heuristic (no public-suffix list dependency): last two labels, three for `co.uk`-style. */
export function registrableDomain(hostname: string): string {
  const labels = hostname.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const tld = labels[labels.length - 1] as string;
  const sld = labels[labels.length - 2] as string;
  const take = tld.length === 2 && SECOND_LEVEL.has(sld) ? 3 : 2;
  return labels.slice(-take).join(".");
}

export type SourceClassification = {
  kind: SourceKind;
  domain: string;
  /** Only first-party, official and third-party pages may be fetched; profile aggregators never are. */
  fetchable: boolean;
};

const PROVIDER_HOSTS = [
  "linkedin.com",
  "zoominfo.com",
  "rocketreach.co",
  "apollo.io",
  "sixtyfour.ai",
];

/**
 * Classifies a source URL. `first_party` = same registrable domain as the ACO's own website(s);
 * `official` = .gov; `provider` = profile aggregators (LinkedIn included; never fetched, no scraping);
 * everything else is `third_party`. Returns null for anything that is not an https URL.
 */
export function classifySource(
  rawUrl: string,
  acoSiteUrls: readonly string[] = [],
): SourceClassification | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  const domain = registrableDomain(url.hostname);
  if (PROVIDER_HOSTS.includes(domain)) return { kind: "provider", domain, fetchable: false };
  if (domain.endsWith(".gov") || domain === "cms.gov")
    return { kind: "official", domain, fetchable: true };
  const own = new Set<string>();
  for (const site of acoSiteUrls) {
    try {
      own.add(registrableDomain(new URL(site.includes("://") ? site : `https://${site}`).hostname));
    } catch {
      // an unparseable roster website simply cannot establish first-party status
    }
  }
  if (own.has(domain)) return { kind: "first_party", domain, fetchable: true };
  return { kind: "third_party", domain, fetchable: true };
}
