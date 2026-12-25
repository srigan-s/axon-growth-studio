import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PARTICIPANTS_SOURCE, PY2024_SOURCE, ROSTER_SOURCE } from "../../convex/sources";
import { opportunitiesFor } from "../../domain/opportunities/match";
import { BEACON_REGISTRY } from "../../domain/opportunities/registry";
import { assembleBrief } from "../../domain/outreach/brief";
import type { OutreachContent } from "../../domain/outreach/types";
import { parseParticipantsCsv } from "../../domain/participants/parse";
import { parsePy2024Csv } from "../../domain/performance/py2024";
import {
  participantNamesOf,
  qualify,
  rosterFactsOf,
  summarize,
} from "../../domain/qualification/assemble";
import { checkKey, makeAssessor } from "../../domain/research/assess";
import { assessFindings, evidenceFrom } from "../../domain/research/evidence";
import type { ResearchResult } from "../../domain/research/types";
import type { VerificationOutcome } from "../../domain/research/verification";
import { parseRosterCsv } from "../../domain/roster/parse";
import { summarizeRosterRecord } from "../../domain/roster/summary";
import type {
  ActivityView,
  DetailView,
  DirectoryRow,
  EnrichmentSourceView,
  OpportunityRollup,
  OutreachData,
  OutreachHubData,
  OverviewData,
  ResearchRunView,
  SourcesPageView,
} from "./view";

type RecordedResearch = {
  externalId: string;
  model: string;
  completedAt: string;
  costMicros: number;
  usage: ResearchRunView["usage"];
  result: ResearchResult;
};
type RecordedDraft = { model: string; costMicros: number; content: OutreachContent };

type RecordedChecks = {
  checkedAt: string;
  checks: Record<string, { findingId: string; url: string; outcome: VerificationOutcome }[]>;
};
const loadChecks = (root: string): RecordedChecks | null => {
  const f = join(root, "fixtures/research/verification.json");
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as RecordedChecks) : null;
};

/** Recorded live runs (fixtures/research, fixtures/outreach): real API output, replayed read-only. */
function loadRecorded(root: string, id: string) {
  const r = join(root, "fixtures/research", `${id}.json`);
  const o = join(root, "fixtures/outreach", `${id}.json`);
  return {
    research: existsSync(r) ? (JSON.parse(readFileSync(r, "utf8")) as RecordedResearch) : null,
    draft: existsSync(o) ? (JSON.parse(readFileSync(o, "utf8")) as RecordedDraft) : null,
  };
}

/**
 * The fixture preview exists only for local development and automated tests. It is OFF in any
 * production build even if GS_DEV_PREVIEW=1 (NODE_ENV is "production" for `next build`/`next start`),
 * and it never reads live Convex data or credentials.
 */
export const isDevPreviewEnabled = (): boolean =>
  process.env.NODE_ENV !== "production" && process.env.GS_DEV_PREVIEW === "1";

export const PREVIEW_DISCLOSURE =
  "Fixture preview: real CMS roster, PY2024 results and participant records from sanitized fixture files, scored locally without sign-in. This is not live workspace data.";

type Preview = {
  extras: Map<string, { runs: ResearchRunView[]; outreach: OutreachData }>;
  rows: DirectoryRow[];
  details: Map<string, DetailView>;
  sources: SourcesPageView;
  enrichmentSources: EnrichmentSourceView[];
  activity: ActivityView;
  overview: OverviewData;
  outreachHub: OutreachHubData;
};

let cache: Promise<Preview> | undefined;

async function build(): Promise<Preview> {
  const root = process.cwd();
  const bytes = new Uint8Array(
    readFileSync(join(root, "fixtures/roster/mssp-roster-2026.sanitized.csv")),
  );
  const manifest = JSON.parse(
    readFileSync(join(root, "fixtures/roster/manifest.json"), "utf8"),
  ) as {
    original: { sha256: string };
    fixture: { sha256: string };
  };
  const parsed = await parseRosterCsv(bytes);
  if (!parsed.ok) throw new Error(`fixture failed to parse: ${parsed.failure.code}`);
  const readOf = (path: string) => new Uint8Array(readFileSync(join(root, path)));
  const manifestOf = (path: string) =>
    JSON.parse(readFileSync(join(root, path), "utf8")) as {
      original: { sha256: string };
      fixture: { sha256: string };
    };
  const pyParsed = await parsePy2024Csv(readOf("fixtures/py2024/py2024.sanitized.csv"));
  const partsParsed = await parseParticipantsCsv(
    readOf("fixtures/participants/participants.sanitized.csv"),
  );
  if (!pyParsed.ok || !partsParsed.ok) throw new Error("enrichment fixtures failed to parse");
  const pyByAco = new Map(pyParsed.records.map((r) => [r.acoId, r]));
  const partsByAco = new Map(partsParsed.records.map((r) => [r.acoId, r]));
  const pyManifest = manifestOf("fixtures/py2024/manifest.json");
  const partsManifest = manifestOf("fixtures/participants/manifest.json");
  const enrichmentSources = [
    { source: PY2024_SOURCE, parsed: pyParsed, manifest: pyManifest, period: "PY2024" },
    {
      source: PARTICIPANTS_SOURCE,
      parsed: partsParsed,
      manifest: partsManifest,
      period: "2026",
    },
  ].map(
    ({ source, parsed, manifest, period }): EnrichmentSourceView => ({
      datasetKey: source.datasetKey,
      period,
      sourceUrl: source.url,
      pinnedSha256: source.pinnedSha256,
      activeSnapshot: {
        status: "active",
        activatedAt: null,
        provenanceKind: "sanitized_fixture",
        originalSha256: manifest.original.sha256,
        inputSha256: manifest.fixture.sha256,
        expectedSha256: manifest.fixture.sha256,
        parserVersion: source.parserVersion,
        schemaHash: parsed.schemaHash,
        records: parsed.records.length,
        ...parsed.counts,
      },
      latestSnapshot: null,
    }),
  );

  const recordedChecks = loadChecks(root);
  const retrievedAt = Date.parse("2026-12-09T00:00:00Z");
  const rows: DirectoryRow[] = [];
  const details = new Map<string, DetailView>();
  const oppCards = new Map<string, ReturnType<typeof opportunitiesFor>>();
  const preview_eligible = new Map<string, number>();
  const extras = new Map<string, { runs: ResearchRunView[]; outreach: OutreachData }>();
  for (const record of parsed.accepted) {
    const s = summarizeRosterRecord(record.cells);
    const pyRecord = pyByAco.get(s.externalId) ?? null;
    const partRecord = partsByAco.get(s.externalId) ?? null;
    const recorded = loadRecorded(root, s.externalId);
    const names0 = participantNamesOf(partRecord?.cells ?? null);
    const checkRows = recordedChecks?.checks[s.externalId] ?? [];
    const assessor = makeAssessor(
      { externalId: s.externalId, name: s.name, participantNames: names0 },
      new Map(checkRows.map((r) => [checkKey(r.findingId, r.url), r.outcome])),
    );
    const qualification = qualify({
      externalId: s.externalId,
      roster: rosterFactsOf("active", s.track, s.aip, s.pss, record.cells),
      py2024Cells: pyRecord?.cells ?? null,
      participantCells: partRecord?.cells ?? null,
      research: recorded.research
        ? evidenceFrom(
            `recorded-${s.externalId}`,
            recorded.research.completedAt,
            recorded.research.result,
            assessor,
          )
        : null,
      // Fixture replay: evaluated on the recording date so the preview is reproducible and never ages.
      asOf: recorded.research?.completedAt.slice(0, 10) ?? "2026-01-01",
    });
    const names = participantNamesOf(partRecord?.cells ?? null);
    const row: DirectoryRow = {
      key: s.externalId,
      ...s,
      rosterStatus: "active",
      q: summarize(qualification, partRecord ? names.length : null),
      research: recorded.research
        ? {
            eligible: Object.values(assessFindings(recorded.research.result, assessor)).filter(
              (a) => a.eligible,
            ).length,
            facts: recorded.research.result.findings.filter((f) => f.kind === "fact").length,
          }
        : null,
    };
    rows.push(row);
    const cards = opportunitiesFor(
      BEACON_REGISTRY,
      qualification,
      partRecord ? names.length : null,
      recorded.research?.result ?? null,
      recorded.research ? assessFindings(recorded.research.result, assessor) : null,
    );
    oppCards.set(s.externalId, cards);
    preview_eligible.set(
      s.externalId,
      recorded.research
        ? Object.values(assessFindings(recorded.research.result, assessor)).filter(
            (a) => a.eligible,
          ).length
        : 0,
    );
    const runs: ResearchRunView[] = recorded.research
      ? [
          {
            id: `recorded-${s.externalId}`,
            status: "completed",
            mode: "recorded",
            model: recorded.research.model,
            completedAt: Date.parse(recorded.research.completedAt),
            costMicros: recorded.research.costMicros,
            error: null,
            usage: recorded.research.usage,
            result: recorded.research.result,
            assessments: assessFindings(recorded.research.result, assessor),
          },
        ]
      : [];
    extras.set(s.externalId, {
      runs,
      outreach: {
        hasResearch: runs.length > 0,
        draft: recorded.draft
          ? {
              id: `recorded-draft-${s.externalId}`,
              version: 1,
              source: "model",
              content: recorded.draft.content,
              model: recorded.draft.model,
              costMicros: recorded.draft.costMicros,
            }
          : null,
        approval: { state: "none" },
        mode: "recorded",
        briefMarkdown: assembleBrief({
          org: { name: s.name, externalId: s.externalId, states: s.states, track: s.track },
          qualification,
          research: recorded.research
            ? {
                runId: `recorded-${s.externalId}`,
                model: recorded.research.model,
                completedAt: recorded.research.completedAt,
                result: recorded.research.result,
              }
            : null,
          content: recorded.draft?.content ?? null,
          opportunities: cards,
          eligibleFindingIds: recorded.research
            ? Object.entries(assessFindings(recorded.research.result, assessor))
                .filter(([, a]) => a.eligible)
                .map(([id]) => id)
            : undefined,
          generatedAt: recorded.research?.completedAt ?? new Date(retrievedAt).toISOString(),
        }),
      },
    });
    details.set(s.externalId, {
      organization: { ...row, nameHistory: [{ name: s.name }] },
      source: {
        status: "active",
        sourceUrl: ROSTER_SOURCE.url,
        periodStart: ROSTER_SOURCE.periodStart,
        periodEnd: ROSTER_SOURCE.periodEnd,
        retrievedAt,
        parserVersion: ROSTER_SOURCE.parserVersion,
        rowNumber: record.rowNumber,
        rowHash: record.rowHash,
        inputSha256: manifest.fixture.sha256,
        expectedSha256: manifest.fixture.sha256,
        provenanceKind: "sanitized_fixture",
        originalSha256: manifest.original.sha256,
      },
      observations: record.cells,
      qualification,
      participants: {
        count: partRecord ? names.length : null,
        names: names.slice(0, 25),
        truncated: names.length > 25,
      },
      citations: [
        {
          dataset: "mssp_roster",
          label: "MSSP ACO roster",
          period: "2026",
          inputSha256: manifest.fixture.sha256,
          provenanceKind: "sanitized_fixture",
          parserVersion: ROSTER_SOURCE.parserVersion,
          rowHash: record.rowHash,
          present: true,
        },
        {
          dataset: "mssp_py2024_results",
          label: "Financial and quality results",
          period: "PY2024",
          inputSha256: pyManifest.fixture.sha256,
          provenanceKind: "sanitized_fixture",
          parserVersion: PY2024_SOURCE.parserVersion,
          rowHash: pyRecord?.rowHash ?? null,
          present: pyRecord !== null,
        },
        {
          dataset: "mssp_participants",
          label: "ACO participants (legal names)",
          period: "2026",
          inputSha256: partsManifest.fixture.sha256,
          provenanceKind: "sanitized_fixture",
          parserVersion: PARTICIPANTS_SOURCE.parserVersion,
          rowHash: partRecord?.rowHash ?? null,
          present: partRecord !== null,
        },
      ],
    });
  }
  const snapshot = {
    key: "fixture",
    status: "active" as const,
    createdAt: retrievedAt,
    activatedAt: retrievedAt,
    provenanceKind: "sanitized_fixture" as const,
    originalSha256: manifest.original.sha256,
    inputSha256: manifest.fixture.sha256,
    expectedSha256: manifest.fixture.sha256,
    rowsRead: parsed.rowsRead,
    accepted: parsed.accepted.length,
    rejected: parsed.rejections.length,
    duplicate: parsed.duplicates,
    nonRecord: parsed.nonRecords,
    failureKind: null,
    failureCode: null,
    failureMessage: null,
  };
  const activity: ActivityView = { runs: [], drafts: [], approvals: [] };
  const overview: OverviewData = {
    activeOrganizations: rows.length,
    researched: 0,
    shortlisted: 0,
    drafts: 0,
    approved: 0,
    pending: [],
    outreachCoverage: { checked: 0, truncated: false },
    recent: [],
    nextActions: [],
    shortlistPreview: [],
    opportunities: [],
    budget: null,
  };
  const rollup = new Map<string, OpportunityRollup>();
  for (const row of rows) {
    const ex = extras.get(row.externalId);
    const run = ex?.runs[0];
    const ref = { organizationId: null, externalId: row.externalId, name: row.name };
    if (run) {
      overview.researched += 1;
      const q = details.get(row.externalId)?.qualification;
      const eligibleIds = preview_eligible.get(row.externalId) ?? 0;
      overview.recent.push({
        ...ref,
        completedAt: run.completedAt ?? 0,
        coverage: q?.coverage ?? 0,
        observedFit: q?.observedFit ?? null,
        disposition: q?.disposition.label ?? "",
        facts: run.result?.findings.filter((f) => f.kind === "fact").length ?? 0,
        eligible: eligibleIds,
      });
      for (const c of oppCards.get(row.externalId) ?? []) {
        const r = rollup.get(c.capabilityId) ?? {
          capability: c.capability,
          orgs: 0,
          supported: 0,
          indicative: 0,
          contextOnly: 0,
        };
        r.orgs += 1;
        if (c.strength === "supported") r.supported += 1;
        else if (c.strength === "indicative") r.indicative += 1;
        else if (c.strength === "context_only") r.contextOnly += 1;
        rollup.set(c.capabilityId, r);
      }
      activity.runs.push({
        ...ref,
        id: run.id,
        status: run.status,
        mode: run.mode,
        model: run.model,
        startedAt: null,
        completedAt: run.completedAt,
        costMicros: run.costMicros,
        reservedMicros: null,
        usage: run.usage as Record<string, number> | null,
        findings: run.result?.findings.length ?? null,
        rejected: run.result?.rejected ?? null,
        checks: null,
        error: run.error,
      });
    }
    const draft = ex?.outreach.draft;
    if (draft) {
      overview.drafts += 1;
      overview.pending.push({ ...ref, state: "none" });
      activity.drafts.push({
        ...ref,
        id: draft.id,
        version: draft.version,
        source: draft.source,
        createdAt: run?.completedAt ?? 0,
        costMicros: draft.costMicros,
        model: draft.model,
      });
    }
  }
  const spent = activity.runs.reduce((n, r) => n + r.costMicros, 0);
  overview.budget = {
    limitMicros: 5_000_000,
    spentMicros: spent,
    reservedMicros: 0,
    realRunsStarted: overview.researched,
    // Fixture state: the recorded runs are the whole allowance, so Discovery previews the exhausted gate.
    realRunsLimit: overview.researched,
  };
  overview.opportunities = [...rollup.values()]
    .sort((x, y) => y.supported - x.supported || y.orgs - x.orgs)
    .slice(0, 4);
  overview.outreachCoverage.checked = overview.drafts;
  if (overview.pending.length > 0)
    overview.nextActions.push(`Review ${overview.pending.length} drafts awaiting approval.`);
  // Preview drafts carry no approval record, so every one is "none" (needs review), like `pending`.
  const outreachHub: OutreachHubData = {
    drafts: activity.drafts.map((x) => ({
      id: x.id,
      organizationId: x.organizationId,
      externalId: x.externalId,
      name: x.name,
      version: x.version,
      source: x.source,
      createdAt: x.createdAt,
      approval: "none",
    })),
    checked: activity.drafts.length,
    truncated: false,
  };
  return {
    activity,
    overview,
    outreachHub,
    extras,
    rows,
    details,
    enrichmentSources,
    sources: {
      sourceUrl: ROSTER_SOURCE.url,
      pinnedSha256: ROSTER_SOURCE.pinnedSha256,
      activeOrganizations: rows.length,
      historicalOnlyOrganizations: 0,
      activeSnapshot: snapshot,
      snapshots: [snapshot],
    },
  };
}

export const loadPreview = (): Promise<Preview> => {
  cache ??= build();
  return cache;
};
