/** Canonical organization identity. Names are history, never keys (DATA_SOURCES entity resolution). */
export const MSSP_NAMESPACE = "mssp";
const ACO_ID_PATTERN = /^A\d{4}$/;

/** Trims and upper-cases; returns null unless the value is a valid MSSP ACO ID. */
export function normalizeAcoId(raw: string): string | null {
  const id = raw.trim().toUpperCase();
  return ACO_ID_PATTERN.test(id) ? id : null;
}

export const canonicalKey = (acoId: string): string => `${MSSP_NAMESPACE}:${acoId}`;

export type NameObservation = { name: string; snapshotId: string };

/** Appends an observation only when the name differs from the latest one. Never rewrites history. */
export function appendNameHistory(
  history: readonly NameObservation[],
  name: string,
  snapshotId: string,
): NameObservation[] {
  const last = history[history.length - 1];
  if (last && last.name === name) return [...history];
  return [...history, { name, snapshotId }];
}
