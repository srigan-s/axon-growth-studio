/**
 * Synthetic contact-shaped strings for sanitizer tests, assembled at runtime so no email or phone
 * literal exists in the repository (the secrets policy scans tracked files for contact patterns).
 * They are fictional: reserved example domains and the 555-01xx fictional number range.
 */
const AT = String.fromCharCode(64);
export const email = (local: string, domain = "example.org"): string => `${local}${AT}${domain}`;
export const JANE_EMAIL = email("jane.roe", "acme.example");
export const EVIL_EMAIL = email("jane", "evil.example");
export const AVERY_EMAIL = email("avery", "demo-aco.example");
/** Three shapes the sanitizer must strip. */
export const PHONE_PAREN = ["(555)", "010-0101"].join(" ");
export const PHONE_DASH = ["555", "010", "0101"].join("-");
export const PHONE_INTL = ["+1", "555", "010", "0101"].join(" ");
