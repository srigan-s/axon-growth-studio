/** Compact USD for explanations, e.g. 19361418 -> "$19.4M", -1234567 -> "-$1.2M". */
export function formatUsdCompact(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const fixed = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1_000_000_000) return `${sign}$${fixed(abs / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${sign}$${fixed(abs / 1_000_000)}M`;
  if (abs >= 1_000) return `${sign}$${fixed(abs / 1_000)}K`;
  return `${sign}$${Math.round(abs)}`;
}

export const formatInt = (value: number): string => Math.round(value).toLocaleString("en-US");
