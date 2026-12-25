import type { ResearchEvidence } from "../research/types";
import type { Cell } from "../values";
import type { ActiveStrategy } from "./config";
import { meetsScaleFilter } from "./policy";
import { compareQualification, scoreOrganization } from "./score";
import type { DispositionKey, Qualification, QualificationInput, RosterFacts } from "./types";

type NamedCell = { column: string; cell: Cell };

export const cellMapOf = (cells: readonly NamedCell[]): Map<string, Cell> =>
  new Map(cells.map((entry) => [entry.column, entry.cell]));

const flagOf = (cell: Cell | undefined): boolean | null =>
  cell?.state === "present" && typeof cell.value === "boolean" ? cell.value : null;

/** Roster facts for scoring. `rosterCells` are the staged roster record cells (may be absent). */
export function rosterFactsOf(
  status: "active" | "historical_only",
  track: "basic" | "enhanced" | "unknown",
  aip: boolean | null,
  pss: boolean | null,
  rosterCells: readonly NamedCell[] | null,
): RosterFacts {
  const map = rosterCells ? cellMapOf(rosterCells) : new Map<string, Cell>();
  return {
    status,
    track,
    aip,
    pss,
    advPay: flagOf(map.get("adv_pay")),
    aim: flagOf(map.get("aim")),
    pcFlex: flagOf(map.get("pc_flex_agreement_status")),
  };
}

export function participantCountOf(cells: readonly NamedCell[] | null): number | null {
  const names = cells?.find((entry) => entry.column === "participant_names")?.cell;
  return names?.state === "present" && Array.isArray(names.value) ? names.value.length : null;
}

export function participantNamesOf(cells: readonly NamedCell[] | null): string[] {
  const names = cells?.find((entry) => entry.column === "participant_names")?.cell;
  return names?.state === "present" && Array.isArray(names.value) ? names.value : [];
}

export function qualify(
  args: {
    externalId: string;
    roster: RosterFacts;
    py2024Cells: readonly NamedCell[] | null;
    participantCells: readonly NamedCell[] | null;
    research?: ResearchEvidence | null;
    /** Evaluation date, YYYY-MM-DD (see QualificationInput.asOf). Required. */
    asOf: string;
  },
  strategy?: ActiveStrategy,
): Qualification {
  const input: QualificationInput = {
    externalId: args.externalId,
    roster: args.roster,
    py2024: args.py2024Cells ? cellMapOf(args.py2024Cells) : null,
    participantCount: participantCountOf(args.participantCells),
    research: args.research ?? null,
    asOf: args.asOf,
  };
  return scoreOrganization(input, strategy);
}

/** Compact, directory-sized view of a qualification. */
export type QualSummary = {
  observedFit: number | null;
  coverage: number;
  numerator: number;
  lowerBound: number;
  upperBound: number;
  disposition: { key: DispositionKey; label: string };
  rankable: boolean;
  scale: { nAb: number | null; tier: number | null };
  financial: Qualification["indicators"]["financial"]["capacity"];
  earnSaveLoss: number | null;
  vbc: { baseline: boolean; differentiators: string[] };
  aipConflict: boolean;
  hasPy2024: boolean;
  participantRecords: number | null;
};

export function summarize(q: Qualification, participantRecords: number | null): QualSummary {
  const scale = q.dimensions.find((d) => d.key === "scale");
  return {
    observedFit: q.observedFit,
    coverage: q.coverage,
    numerator: q.numerator,
    lowerBound: q.lowerBound,
    upperBound: q.upperBound,
    disposition: { key: q.disposition.key, label: q.disposition.label },
    rankable: q.rankable,
    scale: { nAb: q.indicators.scale.nAb, tier: scale?.tier ?? null },
    financial: q.indicators.financial.capacity,
    earnSaveLoss: q.indicators.financial.earnSaveLoss,
    vbc: {
      baseline: q.indicators.vbc.baselineMssp,
      differentiators: q.indicators.vbc.differentiators.map((d) => d.label),
    },
    aipConflict: q.indicators.funding.aipIndicatorsDiffer,
    hasPy2024: q.indicators.financial.capacity !== "no_py2024_record",
    participantRecords,
  };
}

export type QualSort = "qualification" | "fit" | "name" | "scale";
export type QualFilter = {
  sort?: QualSort | undefined;
  /** Only organizations with a PY2024 evidence record. */
  evidence?: "py2024" | undefined;
  financial?: "earned" | undefined;
  vbc?: "differentiated" | undefined;
  /** Minimum scale tier (25/50/75/100) from PY2024 N_AB. */
  minScale?: number | undefined;
};

type Rankable = { name: string; externalId: string; q: QualSummary };

/** Applies qualification filters, then the chosen ordering. Name sort is the stable tie-breaker. */
export function filterAndSortByQualification<T extends Rankable>(
  rows: readonly T[],
  filter: QualFilter,
): T[] {
  const kept = rows.filter((row) => {
    if (filter.evidence === "py2024" && !row.q.hasPy2024) return false;
    if (filter.financial === "earned" && row.q.financial !== "earned_payments") return false;
    if (filter.vbc === "differentiated" && row.q.vbc.differentiators.length === 0) return false;
    if (filter.minScale !== undefined && !meetsScaleFilter(row.q.scale.nAb, filter.minScale)) {
      return false;
    }
    return true;
  });
  const byName = (a: Rankable, b: Rankable) =>
    a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
    a.externalId.localeCompare(b.externalId);
  const sort = filter.sort ?? "qualification";
  if (sort === "name") return kept.sort(byName);
  if (sort === "fit") {
    // Observed fit only: unknown (not shown) sorts last, never as zero; ties by evidence coverage, then name.
    return kept.sort((a, b) => {
      const x = a.q.observedFit;
      const y = b.q.observedFit;
      if (x === null && y === null) return byName(a, b);
      if (x === null) return 1;
      if (y === null) return -1;
      return y - x || b.q.coverage - a.q.coverage || byName(a, b);
    });
  }
  if (sort === "scale") {
    // Unknown scale sorts last (never as zero), then name.
    return kept.sort((a, b) => {
      const x = a.q.scale.nAb;
      const y = b.q.scale.nAb;
      if (x === null && y === null) return byName(a, b);
      if (x === null) return 1;
      if (y === null) return -1;
      return y - x || byName(a, b);
    });
  }
  return kept.sort(
    (a, b) =>
      compareQualification(
        { externalId: a.externalId, q: a.q },
        { externalId: b.externalId, q: b.q },
      ) || byName(a, b),
  );
}
