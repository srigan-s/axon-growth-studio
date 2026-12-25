import { sha256Hex } from "../hash";
import { ACO_WEIGHTS, DIMENSION_ORDER, SEMANTICS_VERSION } from "./policy";
import type { DimensionKey } from "./types";

/**
 * Workspace qualification strategy (M4.1, D48): six predefined dimensions, each with an enabled
 * state and an integer configured weight. Disabled dimensions have effective weight zero but keep
 * their configured weight so they can be re-enabled. Active weights must total exactly 100; nothing
 * is ever redistributed silently.
 */
export type DimensionSetting = { enabled: boolean; weight: number };
export type StrategySettings = Record<DimensionKey, DimensionSetting>;

export { SEMANTICS_VERSION };
/**
 * Version of the research signal to dimension mapping and of the evidence eligibility rules behind it
 * (domain/qualification/evidence.ts, domain/research/attribution.ts). Part of the policy key, so a change
 * here makes every score and outreach approval recorded under the old key stale, by design.
 * signals-v4 (D51): attribution needs the ACO or participant named in a verified source URL or excerpt
 * (never the model's statement or title); Need burden signals need a documented_need label.
 */
export const SIGNAL_MAPPING_VERSION = "signals-v4";

export const DEFAULT_SETTINGS: StrategySettings = Object.fromEntries(
  DIMENSION_ORDER.map((key) => [key, { enabled: true, weight: ACO_WEIGHTS[key] }]),
) as StrategySettings;

export const cloneSettings = (s: StrategySettings): StrategySettings =>
  Object.fromEntries(
    DIMENSION_ORDER.map((key) => [key, { enabled: s[key].enabled, weight: s[key].weight }]),
  ) as StrategySettings;

/** Effective weights: configured weight when enabled, else 0. */
export const effectiveWeights = (s: StrategySettings): Record<DimensionKey, number> =>
  Object.fromEntries(
    DIMENSION_ORDER.map((key) => [key, s[key].enabled ? s[key].weight : 0]),
  ) as Record<DimensionKey, number>;

export const activeTotal = (s: StrategySettings): number =>
  DIMENSION_ORDER.reduce((sum, key) => sum + (s[key].enabled ? s[key].weight : 0), 0);

export type SettingsValidation =
  | { ok: true; settings: StrategySettings }
  | { ok: false; errors: string[] };

/** Validates untrusted input. Never repairs, rounds or redistributes: an invalid strategy is rejected. */
export function validateSettings(input: unknown): SettingsValidation {
  const errors: string[] = [];
  const raw = (input ?? {}) as Record<string, unknown>;
  const out: Partial<StrategySettings> = {};
  for (const key of Object.keys(raw)) {
    if (!(DIMENSION_ORDER as readonly string[]).includes(key))
      errors.push(`Unknown dimension: ${key}.`);
  }
  for (const key of DIMENSION_ORDER) {
    const d = raw[key] as { enabled?: unknown; weight?: unknown } | undefined;
    if (!d || typeof d !== "object") {
      errors.push(`${key}: missing.`);
      continue;
    }
    if (typeof d.enabled !== "boolean") errors.push(`${key}: enabled must be true or false.`);
    if (
      typeof d.weight !== "number" ||
      !Number.isInteger(d.weight) ||
      d.weight < 0 ||
      d.weight > 100
    ) {
      errors.push(`${key}: weight must be a whole number from 0 to 100.`);
    }
    if (typeof d.enabled === "boolean" && typeof d.weight === "number") {
      out[key] = { enabled: d.enabled, weight: d.weight };
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  const settings = out as StrategySettings;
  const enabled = DIMENSION_ORDER.filter((k) => settings[k].enabled);
  if (enabled.length === 0) return { ok: false, errors: ["Enable at least one dimension."] };
  const total = activeTotal(settings);
  if (total !== 100) {
    return {
      ok: false,
      errors: [
        `Active weights must total exactly 100 (currently ${total}). Nothing is redistributed automatically.`,
      ],
    };
  }
  if (enabled.some((k) => settings[k].weight === 0)) {
    return {
      ok: false,
      errors: ["An enabled dimension needs a weight of at least 1; disable it instead."],
    };
  }
  return { ok: true, settings };
}

export const sameSettings = (a: StrategySettings, b: StrategySettings): boolean =>
  DIMENSION_ORDER.every((k) => a[k].enabled === b[k].enabled && a[k].weight === b[k].weight);

/**
 * Semantic policy identity: what a score means, not which revision row holds it. Two revisions with
 * the same scoring semantics, signal mapping, enabled states and weights have the same key (so a reset
 * to defaults reproduces the default key). Revision numbers identify rows, never semantics.
 */
export async function policyKeyOf(s: StrategySettings): Promise<string> {
  const canonical = JSON.stringify({
    semantics: SEMANTICS_VERSION,
    signals: SIGNAL_MAPPING_VERSION,
    dimensions: DIMENSION_ORDER.map((k) => [k, s[k].enabled, s[k].weight]),
  });
  return (await sha256Hex(canonical)).slice(0, 12);
}

/** What scoring consumes: settings plus identity. revision 0 is the implicit default. */
export type ActiveStrategy = {
  revision: number;
  settings: StrategySettings;
  policyKey: string;
};

/** The legacy MVP policy label kept only so historical rows stay readable. */
export const LEGACY_POLICY_VERSION = "mvp-2026-12-v2";

/**
 * Policy key of DEFAULT_SETTINGS under the current semantics, precomputed so pure code (previews,
 * tests, the implicit revision 0) can score synchronously. A test asserts it equals
 * `policyKeyOf(DEFAULT_SETTINGS)`; changing semantics, mapping or defaults fails that test until updated.
 */
export const DEFAULT_POLICY_KEY = "d22ff8067063";

/** The implicit revision 0: used when a workspace has never saved a strategy. */
export const DEFAULT_ACTIVE_STRATEGY: ActiveStrategy = {
  revision: 0,
  settings: DEFAULT_SETTINGS,
  policyKey: DEFAULT_POLICY_KEY,
};
