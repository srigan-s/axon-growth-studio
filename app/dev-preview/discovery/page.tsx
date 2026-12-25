import {
  HARD_BUDGET_LIMIT_MICROS,
  MAX_REAL_RESEARCH_RUNS,
  RESEARCH_RESERVE_MICROS,
} from "../../../domain/research/budget";
import { PreviewDiscovery } from "../../_components/PreviewDiscovery";
import { loadPreview } from "../../_lib/devPreview";

export default async function Page() {
  const { rows, overview } = await loadPreview();
  const b = overview.budget;
  return (
    <PreviewDiscovery
      rows={rows}
      budget={{
        limitMicros: b?.limitMicros ?? HARD_BUDGET_LIMIT_MICROS,
        spentMicros: b?.spentMicros ?? 0,
        reservedMicros: b?.reservedMicros ?? 0,
        reservePerRunMicros: RESEARCH_RESERVE_MICROS,
        realRunsStarted: b?.realRunsStarted ?? 0,
        realRunsLimit: b?.realRunsLimit ?? MAX_REAL_RESEARCH_RUNS,
      }}
    />
  );
}
