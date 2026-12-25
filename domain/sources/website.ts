import type { HttpClient } from "./http";
import type { AdapterResult, RawContact, RawSource } from "./types";

const PAGE_HINTS =
  /\b(?:team|leadership|management|people|about|science|platform|technology|pipeline|research|careers?|jobs|news|press|discovery)\b/i;
const MAX_PAGES = 7;
const MAX_TEXT = 14_000;

/** Refuses anything that is not a plain public domain name, so a stored website cannot point inwards. */
export function publicHosts(domain: string): string[] | null {
  const d = domain.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d)) return null;
  if (/\.(?:local|localhost|internal|intranet|lan|home|corp|test|example|invalid|arpa)$/.test(d))
    return null;
  return [d, `www.${d}`];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  ndash: "-",
  mdash: "-",
};
const decode = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#")) {
      const n =
        code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });

/** Visible text, one block per line. Scripts, styles and hidden templates are dropped. */
export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(
        /<(?:br|\/?(?:p|div|li|ul|ol|h[1-6]|section|article|tr|td|header|footer|nav|figure|figcaption|main|button))\b[^>]*>/gi,
        "\n",
      )
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const pageTitle = (html: string) =>
  decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);

export function internalLinks(html: string, base: string, hosts: readonly string[]): string[] {
  const out = new Map<string, number>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const url = new URL(decode(m[1] ?? ""), base);
      if (url.protocol !== "https:" || !hosts.includes(url.hostname)) continue;
      if (/\.(?:pdf|jpe?g|png|zip|docx?|xlsx?|mp4)$/i.test(url.pathname) || url.pathname === "/")
        continue;
      const label = `${url.pathname.replace(/[-_/]/g, " ")} ${(m[2] ?? "").replace(/<[^>]+>/g, " ")}`;
      if (!PAGE_HINTS.test(label)) continue;
      const priority = /team|leader|management|people/i.test(label)
        ? 0
        : /science|platform|technolog/i.test(label)
          ? 1
          : 2;
      const depth = url.pathname.split("/").filter(Boolean).length;
      const key = `${url.origin}${url.pathname}`;
      out.set(key, Math.min(out.get(key) ?? 99, priority * 3 + depth));
    } catch {
      // Unparseable link: ignore it.
    }
  }
  return [...out].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(([u]) => u);
}

/** Minimal robots.txt check for the `*` group. */
export function robotsAllows(robots: string, path: string): boolean {
  let applies = false;
  let inAgents = false;
  let best = { len: -1, allow: true };
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const field = (m[1] ?? "").toLowerCase();
    const value = (m[2] ?? "").trim();
    if (field === "user-agent") {
      applies = (inAgents && applies) || value === "*";
      inAgents = true;
      continue;
    }
    inAgents = false;
    if (!applies || !value) continue;
    const prefix = value.replace(/\*.*$/, "").replace(/\$$/, "");
    if (path.startsWith(prefix) && prefix.length > best.len)
      best = { len: prefix.length, allow: field === "allow" };
  }
  return best.allow;
}

const ROLE =
  /\b(?:chief (?:scientific|technology|executive|medical|data|digital|information|AI|innovation|research) officer|(?:senior |executive )?vice president|SVP|EVP|VP|(?:global )?head of|(?:senior |executive )?director)\b/i;
const ROLE_FOCUS =
  /chief (?:scientific|technology|executive|data|digital|AI|innovation|research)|research|discovery|chemistry|computation|comput|informatics|data|\bAI\b|machine learning|technology|science|structural|modell?ing|biology/i;
const NAME =
  /^((?:Dr\.? |Prof\.? )?[A-Z][\p{L}'’.-]+(?: [A-Z]\.?)?(?: (?:van|von|de|der|den|di|la|le|al|bin))*(?: [A-Z][\p{L}'’-]+){1,2})(?:,? ?(?:Ph\.? ?D\.?|M\.? ?D\.?|D\.? ?Phil\.?|MBA|M\.?B\.?A\.?|MSc?|M\.S\.|FRSC|FRS|JD|PharmD|MPH)\.?)*,?$/u;
const NOT_A_NAME =
  /\b(?:Our|The|Team|About|Board|Leadership|Management|Contact|News|Read|More|Learn|View|Chief|Head|Vice|Director|Officer|Research|Drug|Discovery|Science|Company|Therapeutics|Pharma\w*|University|Inc|Clinical|Program|Pipeline|Careers|Scientific|Advisory|Technology|Platform|Privacy|Policy|San|New|Cambridge|Boston|London)\b/;

/** Only pairs a name with a title when they sit on the same line or adjacent lines of a page the organization publishes. */
export function parseLeadership(text: string, url: string, title: string): RawContact[] {
  const lines = text.split("\n");
  const out = new Map<string, RawContact>();
  const nameOf = (s: string | undefined) => {
    const m = s && s.length < 70 ? NAME.exec(s.trim()) : null;
    return m?.[1] && !NOT_A_NAME.test(m[1]) ? m[1].replace(/^(?:Dr|Prof)\.? /, "") : null;
  };
  const add = (name: string, role: string) => {
    if (!out.has(name))
      out.set(name, {
        name,
        role: role.replace(/\s+/g, " ").trim(),
        basis: "official_page",
        sourceUrl: url,
        sourceTitle: title,
        seenOn: null,
      });
  };
  lines.forEach((line, i) => {
    if (line.length > 110 || !ROLE.test(line) || !ROLE_FOCUS.test(line)) return;
    const before = nameOf(lines[i - 1]);
    if (before && !nameOf(line)) {
      add(before, line);
      return;
    }
    const same =
      /^(.{5,60}?)(?:,| [-–|] ) ?((?:chief|senior|executive|vice|global|head|director|SVP|EVP|VP)\b.*)$/i.exec(
        line,
      );
    const inline = nameOf(same?.[1]);
    if (inline && same?.[2]) add(inline, same[2]);
  });
  return [...out.values()];
}

/** Reads a handful of pages from one organization's own domain. */
export async function getWebsite(http: HttpClient, domain: string): Promise<AdapterResult> {
  const hosts = publicHosts(domain);
  if (!hosts) return { sources: [], contacts: [], found: 0 };
  let home = `https://${domain}/`;
  let robots = "";
  try {
    robots = await http.text(`https://${domain}/robots.txt`, hosts);
    if (/<html/i.test(robots)) robots = "";
  } catch {
    // No robots.txt means no restriction.
  }
  let html: string;
  if (!robotsAllows(robots, "/")) return { sources: [], contacts: [], found: 0 };
  try {
    html = await http.text(home, hosts);
  } catch {
    home = `https://www.${domain}/`;
    html = await http.text(home, hosts);
  }
  const pages: { url: string; html: string }[] = [{ url: home, html }];
  const links = internalLinks(html, home, hosts).filter((u) =>
    robotsAllows(robots, new URL(u).pathname),
  );
  for (const url of links.slice(0, MAX_PAGES - 1)) {
    try {
      pages.push({ url, html: await http.text(url, hosts) });
    } catch {
      // A missing sub-page is not a failure of the whole site.
    }
  }
  const sources: RawSource[] = [];
  const contacts: RawContact[] = [];
  for (const p of pages) {
    const text = htmlToText(p.html);
    if (text.length < 120) continue;
    const title = pageTitle(p.html) || p.url;
    sources.push({
      externalId: p.url,
      provider: "website",
      sourceType: "website",
      title,
      content: text.slice(0, MAX_TEXT),
      url: p.url,
      publishedAt: null,
      attribution: "owner",
    });
    contacts.push(...parseLeadership(text, p.url, title));
  }
  return { sources, contacts, found: sources.length };
}
