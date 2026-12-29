import { decode } from "../text";
import { TransientFetchError } from "./fetchBounded";
import type { HttpClient } from "./http";
import type { AdapterResult, RawContact, RawSource } from "./types";

const PAGE_HINTS =
  /\b(?:team|leadership|management|people|about|science|platform|technology|pipeline|research|careers?|jobs|news|press|discovery)\b/i;
const MAX_PAGES = 7;
const MAX_TEXT = 14_000;
const SITE_BUDGET_MS = 45_000;

/** Refuses anything that is not a plain public domain name, so a stored website cannot point inwards. */
export function publicHosts(domain: string): string[] | null {
  const d = domain.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d)) return null;
  if (/\.(?:local|localhost|internal|intranet|lan|home|corp|test|example|invalid|arpa)$/.test(d))
    return null;
  return [d, `www.${d}`];
}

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

export const pageTitle = (html: string) =>
  decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);

export function internalLinks(html: string, base: string, hosts: readonly string[]): string[] {
  const out = new Map<string, { url: string; score: number }>();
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
      // The same page is often linked with and without "www." or a trailing slash.
      const page = `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/$/, "")}`;
      const score = priority * 3 + depth;
      const old = out.get(page);
      if (!old || score < old.score) out.set(page, { url: `${url.origin}${url.pathname}`, score });
    } catch {
      // Unparseable link: ignore it.
    }
  }
  return [...out.values()]
    .sort((a, b) => a.score - b.score || (a.url < b.url ? -1 : 1))
    .map((p) => p.url);
}

/** In a robots.txt rule `*` stands for any text, and a final `$` means the address ends there. */
function ruleMatches(rule: string, path: string): boolean {
  const ends = rule.endsWith("$");
  const [first = "", ...rest] = (ends ? rule.slice(0, -1) : rule).split("*");
  if (!path.startsWith(first)) return false;
  const last = ends ? rest.pop() : undefined;
  let at = first.length;
  for (const piece of rest) {
    const found = path.indexOf(piece, at);
    if (found < 0) return false;
    at = found + piece.length;
  }
  if (!ends) return true;
  return last === undefined
    ? at === path.length
    : path.length - last.length >= at && path.endsWith(last);
}

/** Checks the rules for all robots. The longest matching rule decides, and a tie allows. */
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
    if (!applies || !value || value.length < best.len || !ruleMatches(value, path)) continue;
    const allow = field === "allow";
    if (value.length > best.len || allow) best = { len: value.length, allow };
  }
  return best.allow;
}

const ROLE =
  /\b(?:chief (?:scientific|technology|executive|medical|data|digital|information|AI|innovation|research) officer|(?:senior |executive )?vice president|SVP|EVP|VP|(?:global )?head of|(?:senior |executive )?director|CEO|CSO|CTO|(?:co-?)?founder)\b/i;
const ROLE_FOCUS =
  /chief (?:scientific|technology|executive|data|digital|AI|innovation|research)|\bC[EST]O\b|founder|research|discovery|chemistry|computation|comput|informatics|data|\bAI\b|machine learning|technology|science|structural|modell?ing|biology/i;
const NAME =
  /^((?:Dr\.? |Prof\.? )?[A-Z][\p{L}'’.-]+(?: [A-Z]\.?)?(?: (?:van|von|de|der|den|di|la|le|al|bin))*(?: [A-Z][\p{L}'’-]+){1,2})(?:,? ?(?:Ph\.? ?D\.?|M\.? ?D\.?|M\.? ?A\.?|B\.? ?A\.?|MBBS|CFA|J\.D\.|D\.? ?Phil\.?|MBA|M\.?B\.?A\.?|MSc?|M\.S\.|FRSC|FRS|JD|PharmD|MPH)\.?)*,?$/u;
/** Past jobs, advisers and other employers are not current decision-makers here. */
const NOT_CURRENT =
  /\b(?:former(?:ly)?|ex-|professor|author of|advis[eo]r|board member|retired|emerit)/i;
/** "CEO, Another Therapeutics" on a board page describes a job somewhere else. */
const OTHER_EMPLOYER =
  /,\s+[A-Z][\w&.-]*(?: [A-Z][\w&.-]*)* (?:Therapeutics|Pharma\w*|Biopharma|Biosciences?|Ventures?|Capital|Partners|Inc|University|Holdings|Bio)\b/;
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
    if (NOT_CURRENT.test(line) || OTHER_EMPLOYER.test(line)) return;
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

/** A missing robots.txt means no restriction. One that cannot be reached means the site is not read. */
export async function readRobots(http: HttpClient, home: string, hosts: readonly string[]) {
  try {
    const robots = await http.text(`${home}robots.txt`, hosts);
    return /<html/i.test(robots) ? "" : robots;
  } catch (e) {
    if (e instanceof TransientFetchError) throw e;
    return "";
  }
}

/** Reads a handful of pages from one organization's own domain. */
export async function getWebsite(http: HttpClient, domain: string): Promise<AdapterResult> {
  const hosts = publicHosts(domain);
  if (!hosts) return { sources: [], contacts: [], found: 0 };
  const deadline = Date.now() + SITE_BUDGET_MS;
  let site: { home: string; html: string; robots: string } | null = null;
  let failure: unknown = null;
  for (const host of hosts) {
    const home = `https://${host}/`;
    try {
      const robots = await readRobots(http, home, hosts);
      if (!robotsAllows(robots, "/")) return { sources: [], contacts: [], found: 0 };
      site = { home, robots, html: await http.text(home, hosts) };
      break;
    } catch (e) {
      failure = e;
    }
  }
  if (!site) throw failure;
  const { home, html, robots } = site;
  const pages: { url: string; html: string }[] = [{ url: home, html }];
  const links = internalLinks(html, home, hosts).filter((u) =>
    robotsAllows(robots, new URL(u).pathname),
  );
  for (const url of links.slice(0, MAX_PAGES - 1)) {
    if (Date.now() > deadline) break;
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
