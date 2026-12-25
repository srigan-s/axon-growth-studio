import type { Cell } from "../values";
import { formatInt, formatUsdCompact } from "./format";
import { LARGE_PARTICIPANT_LIST } from "./policy";
import type { EvidenceRef, Hypothesis, QualificationInput } from "./types";

const ref = (column: string, display: string): EvidenceRef => ({
  dataset: "mssp_py2024_results",
  period: "PY2024",
  column,
  display,
});
const flag = (cell: Cell | undefined) =>
  cell?.state === "present" && typeof cell.value === "boolean" ? cell.value : null;
const num = (cell: Cell | undefined) =>
  cell?.state === "present" && typeof cell.value === "number" ? cell.value : null;
const text = (cell: Cell | undefined) =>
  cell?.state === "present" && typeof cell.value === "string" ? cell.value : null;

/**
 * Workflow opportunities are HYPOTHESES for discovery, each tied to the verified facts that suggest
 * it. They carry no score, no disposition effect and no claim that a need exists.
 */
export function buildHypotheses(input: QualificationInput): Hypothesis[] {
  const out: Hypothesis[] = [];
  const py = input.py2024;
  const metQps = flag(py?.get("Met_QPS"));
  if (metQps === false) {
    out.push({
      id: "quality-reporting",
      title: "Quality measure performance and reporting workflows",
      discoveryQuestion:
        "PY2024 shows the quality performance standard was not met. How does the team track measures and close gaps today?",
      basis: [ref("Met_QPS", "Not met")],
    });
  }
  const earn = num(py?.get("EarnSaveLoss"));
  if (text(py?.get("Risk_Model")) === "Two-Sided" && earn !== null && earn < 0) {
    out.push({
      id: "financial-performance",
      title: "Financial performance and benchmark analytics",
      discoveryQuestion:
        "Under two-sided risk, PY2024 ended with owed shared losses. How is performance against benchmark monitored during the year?",
      basis: [ref("Risk_Model", "Two-Sided"), ref("EarnSaveLoss", formatUsdCompact(earn))],
    });
  }
  if (input.participantCount !== null && input.participantCount >= LARGE_PARTICIPANT_LIST) {
    out.push({
      id: "participant-coordination",
      title: "Coordination across a large participant network",
      discoveryQuestion: `The ACO lists ${formatInt(input.participantCount)} participant legal-name records (not a site count). How is data and communication coordinated across participants?`,
      basis: [
        {
          dataset: "mssp_participants",
          period: "2026",
          column: "Par_LBN",
          display: `${formatInt(input.participantCount)} legal-name records`,
        },
      ],
    });
  }
  const r = input.roster;
  if (r.aip === true || r.pss === true || flag(py?.get("AIP")) === true) {
    out.push({
      id: "investment-planning",
      title: "Infrastructure investment planning",
      discoveryQuestion:
        "The organization participates in advance or prepaid funding. How are infrastructure and technology investments being planned? (Funding context only; no budget is implied.)",
      basis: [
        ...(r.aip === true
          ? [{ dataset: "mssp_roster" as const, period: "2026", column: "aip", display: "Yes" }]
          : []),
        ...(r.pss === true
          ? [{ dataset: "mssp_roster" as const, period: "2026", column: "pss", display: "Yes" }]
          : []),
        ...(flag(py?.get("AIP")) === true ? [ref("AIP", "Yes")] : []),
      ],
    });
  }
  return out;
}
