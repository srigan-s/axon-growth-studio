/**
 * Plain-language wording for network refusals. The backend keeps its structured error code and its reason
 * code (`edge_exists: ...`); the UI shows this text instead of the raw code. Pure, so it is tested without a
 * backend. An unknown message passes through unchanged (never hidden), only a leading `code:` is removed.
 */
export const EDGE_ERROR_TEXT: Record<string, string> = {
  valley_not_configured: "Valley is not configured, so Valley connections cannot be recorded.",
  self_edge: "Choose two different people.",
  endpoint_not_in_workspace: "One of the people could not be found in this workspace.",
  endpoint_suppressed: "One of these people was removed or suppressed and cannot be connected.",
  basis_provider_mismatch: "That source does not match how the connection was entered.",
  synthetic_edge_needs_synthetic_endpoints:
    "Synthetic connections can only join synthetic test people.",
  real_edge_touches_synthetic_person: "A real connection cannot involve a synthetic test person.",
  note_too_long: "The note is too long. Shorten it.",
  evidence_url_invalid: "The source link must be a public https link.",
  strength_required: "Choose how strong the relationship is.",
  association_type_forbidden: "A relationship does not have an association type.",
  strong_needs_supporting_evidence:
    "A strong relationship needs a source link or a note of at least 20 characters describing how they worked together.",
  strong_needs_reviewer_confirmation:
    "A strong relationship must be confirmed by an administrator or reviewer.",
  strength_forbidden: "An association has no strength. Only a relationship does.",
  association_type_required: "Choose what the source documents.",
  association_needs_evidence_url:
    "A documented association needs a public source link that shows it.",
};

const sentence = (s: string): string => (s === "" ? s : s.charAt(0).toUpperCase() + s.slice(1));

export function friendlyNetworkError(message: string): string {
  const parts = message.split(", ");
  if (parts.length > 0 && parts.every((p) => p in EDGE_ERROR_TEXT)) {
    return parts.map((p) => EDGE_ERROR_TEXT[p]).join(" ");
  }
  const m = /^([a-z][a-z_]*): (.+)$/s.exec(message);
  return m?.[2] ? sentence(m[2]) : message;
}
