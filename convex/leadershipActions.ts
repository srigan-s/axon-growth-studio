import { v } from "convex/values";
import { HALTING, type LeadershipProvider } from "../domain/people/provider";
import { classifySource } from "../domain/people/sources";
import { buildClaims, type FetchedPage, htmlToText, looksBinary } from "../domain/people/verify";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { fetchBounded } from "./lib/fetchBounded";
import { fixtureProvider } from "./lib/fixtureProvider";
import { sixtyfourProvider } from "./lib/sixtyfour";

const MAX_PAGES = 4;
const PAGE_LIMITS = { maxBytes: 1_500_000, timeoutMs: 10_000, maxRedirects: 3 };

/** Fetches first-party pages only (never LinkedIn, never third-party), bounded and allow-listed per host. */
async function fetchPages(urls: string[]): Promise<Map<string, FetchedPage>> {
  const pages = new Map<string, FetchedPage>();
  const hosts = urls.map((u) => new URL(u).hostname);
  for (const url of urls.slice(0, MAX_PAGES)) {
    try {
      const bytes = await fetchBounded(url, { ...PAGE_LIMITS, allowedHosts: hosts });
      pages.set(
        url,
        looksBinary(bytes)
          ? { format: "pdf_or_binary" }
          : { format: "text", text: htmlToText(new TextDecoder().decode(bytes)) },
      );
    } catch {
      pages.set(url, { format: "failed" });
    }
  }
  return pages;
}

/**
 * Executes one discovery run. The only place SIXTYFOUR_API_KEY is read (never logged, stored or returned).
 * All provider text is untrusted: it is parsed, sanitized and re-validated by the recording mutation.
 */
export const execute = internalAction({
  args: { runId: v.id("leadershipRuns") },
  returns: v.object({ halt: v.boolean() }),
  handler: async (ctx, args): Promise<{ halt: boolean }> => {
    const subject = await ctx.runMutation(internal.leadership.markRunning, { runId: args.runId });
    if (!subject) return { halt: false };
    let provider: LeadershipProvider | null = null;
    if (subject.provider === "fixture") provider = fixtureProvider;
    else if (process.env.SIXTYFOUR_API_KEY) {
      provider = sixtyfourProvider({ apiKey: process.env.SIXTYFOUR_API_KEY });
    }
    if (!provider) {
      await ctx.runMutation(internal.leadership.failRun, {
        runId: args.runId,
        code: "not_configured",
        billing: { kind: "none" },
      });
      return { halt: true };
    }
    let outcome: Awaited<ReturnType<LeadershipProvider["discover"]>>;
    try {
      outcome = await provider.discover({
        organization: {
          externalId: subject.externalId,
          name: subject.name,
          reportingUrl: subject.reportingUrl,
        },
        idempotencyKey: subject.requestKey,
      });
    } catch {
      outcome = { ok: false, code: "unavailable", billing: { kind: "unknown" } };
    }
    if (!outcome.ok) {
      await ctx.runMutation(internal.leadership.failRun, {
        runId: args.runId,
        code: outcome.code,
        billing: outcome.billing,
        ...(outcome.jobId ? { jobId: outcome.jobId } : {}),
      });
      return { halt: HALTING.has(outcome.code) };
    }
    const siteUrls = subject.reportingUrl ? [subject.reportingUrl] : [];
    const kindOf = (url: string) => classifySource(url, siteUrls)?.kind ?? null;
    const wanted = new Set<string>(subject.reportingUrl ? [subject.reportingUrl] : []);
    for (const lead of outcome.leads) {
      for (const u of lead.sourceUrls) {
        const kind = kindOf(u);
        if (kind === "first_party" || kind === "official") wanted.add(u);
      }
    }
    const pages = subject.reportingUrl ? await fetchPages([...wanted]) : new Map();
    const claims = buildClaims({
      leads: outcome.leads,
      acoName: subject.name,
      reportingUrl: subject.reportingUrl,
      pages,
      kindOf,
      now: Date.now(),
    });
    await ctx.runMutation(internal.leadership.recordResult, {
      runId: args.runId,
      jobId: outcome.jobId,
      creditTenths: outcome.billing.tenths,
      leads: outcome.leads,
      claims,
      rejectedLeads: outcome.rejectedLeads,
    });
    return { halt: false };
  },
});
