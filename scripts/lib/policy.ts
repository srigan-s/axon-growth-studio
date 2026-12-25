/** Supplementary project policy checks that complement Gitleaks (never replace it). */

const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g;
const US_PHONE = /(?<![\d.])\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}(?![\d.])/g;
const ALLOWED_EMAIL_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "anthropic.com",
]);

export type PolicyFinding = { rule: "email" | "phone"; line: number };

/** Finds probable personal contact data. Reports rule and line only, never the matched text. */
export function findContactData(text: string): PolicyFinding[] {
  const findings: PolicyFinding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const match of line.matchAll(EMAIL)) {
      const domain = match[0].split("@")[1]?.toLowerCase() ?? "";
      if (!ALLOWED_EMAIL_DOMAINS.has(domain)) findings.push({ rule: "email", line: index + 1 });
    }
    if (US_PHONE.test(line)) findings.push({ rule: "phone", line: index + 1 });
    US_PHONE.lastIndex = 0;
  });
  return findings;
}
