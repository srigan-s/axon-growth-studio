import type { DimensionKey, DimensionResult } from "./types";

/** The five states a dimension can be in. Disabled and Unknown are never scored and never zero. */
export type StatusLabel = "Disabled" | "Unknown" | "Not met" | "Moderate" | "Strong";

export function statusLabel(d: Pick<DimensionResult, "enabled" | "status">): StatusLabel {
  if (!d.enabled) return "Disabled";
  switch (d.status) {
    case "strong":
      return "Strong";
    case "moderate":
      return "Moderate";
    case "not_met":
      return "Not met";
    default:
      return "Unknown";
  }
}

/** One short plain-language line per dimension for the strategy editor. */
export const DIMENSION_SUMMARY: Record<DimensionKey, string> = {
  need: "Operational pressure the organization has stated or shown.",
  financial: "Evidence that the organization can fund new work.",
  vbc: "How far its Medicare payment model puts it at financial risk.",
  readiness: "Signs it is ready to adopt new technology or programs.",
  scale: "How many Medicare beneficiaries the ACO is accountable for.",
  timing: "Recent events that make now a good time to engage.",
};

/**
 * Scoring criteria shown in the editor. These restate D48 and domain/qualification/{score,evidence}.ts;
 * a test keeps the keys complete. Unknown is never scored as zero.
 */
export const DIMENSION_CRITERIA: Record<
  DimensionKey,
  { strong: string; moderate: string; notMet: string; unknown: string }
> = {
  need: {
    strong:
      "Verified research on the organization itself (direct attribution) reporting a workforce, capacity or quality-performance pressure.",
    moderate:
      "The same kind of signal from participant evidence, a risk or contract change, or a verified administrative job posting (receptionist, scheduling, referral or similar) dated within 60 days. Hiring alone is never Strong.",
    notMet: "Not reachable from public research; never assumed.",
    unknown: "No verified finding meets a criterion.",
  },
  financial: {
    strong:
      "Direct, verified research dated within 12 months showing the organization's own budget, capital commitment or investment.",
    moderate: "CMS reports positive earned shared savings.",
    notMet: "CMS reports zero or negative savings and no stronger evidence exists.",
    unknown: "No CMS result record and no qualifying research.",
  },
  vbc: {
    strong: "Two-sided risk: the 2026 roster shows the Enhanced track, or PY2024 shows Two-Sided.",
    moderate: "One-sided risk in PY2024.",
    notMet: "Reserved; not used for this dimension.",
    unknown: "Basic or unknown track without a risk model, or not on the active roster.",
  },
  readiness: {
    strong: "Direct, verified research on a technology initiative.",
    moderate: "Participant or indirect evidence of a technology or new initiative.",
    notMet: "Not reachable from public research; never assumed.",
    unknown: "No verified finding meets a criterion.",
  },
  scale: {
    strong: "15,000 or more assigned beneficiaries (PY2024).",
    moderate: "5,000 to 14,999 assigned beneficiaries.",
    notMet: "Fewer than 5,000 assigned beneficiaries.",
    unknown: "Beneficiary count missing or invalid.",
  },
  timing: {
    strong: "Direct research dated within 12 months of a technology initiative or new initiative.",
    moderate:
      "Within 12 months: participant evidence of the same, or a leadership change, expansion or merger, contract change, workforce or quality pressure.",
    notMet: "Not reachable from public research; never assumed.",
    unknown: "No dated, verified finding meets a criterion.",
  },
};
