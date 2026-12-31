/** Set by `npm run model`. Only an address on this computer counts, so papers and notes can't be sent elsewhere. */
export function localModelUrl(): string | null {
  const url = URL.parse(process.env.LOCAL_MODEL_URL ?? "");
  return url &&
    /^https?:$/.test(url.protocol) &&
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    ? url.origin
    : null;
}

/** For the seven research agents. It never changes which model looks for a demo. */
export const hasResearchKey = () => Boolean(process.env.OPENAI_API_KEY);
export const hasModelKey = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** The model that looks for a demo. Without one, the match goes by the words in the papers. */
export const demoModel = (paid: boolean): "claude" | "local" | null =>
  paid && hasModelKey() ? "claude" : localModelUrl() ? "local" : null;
