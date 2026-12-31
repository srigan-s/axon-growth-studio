/** Who the log names for anything done on a private page. */
export const CUSTOMER = "customer:link";

/** The part of a private link nobody can guess. Call it from an action: only those have real randomness. */
export const newToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replaceAll("+", "-")
    .replaceAll("/", "_");
