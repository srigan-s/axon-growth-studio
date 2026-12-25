import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findContactData } from "../scripts/lib/policy";
import { resolveGitleaks } from "../scripts/secrets";

/** Synthetic, runtime-generated, GitHub-PAT-shaped token. Never committed; random on every run. */
function syntheticToken(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = randomBytes(36);
  let body = "";
  for (const byte of bytes) body += alphabet[byte % alphabet.length];
  return `ghp_${body}`;
}

function scanDir(dir: string): number {
  const bin = resolveGitleaks();
  const result = spawnSync(
    bin,
    ["dir", dir, "--config", ".gitleaks.toml", "--no-banner", "--redact", "--exit-code", "1"],
    { encoding: "utf8" },
  );
  return result.status ?? -1;
}

describe("secret scanning positive control", () => {
  it("gitleaks detects a synthetic credential and passes a clean directory", () => {
    const dirty = mkdtempSync(join(tmpdir(), "gs-secret-pos-"));
    const clean = mkdtempSync(join(tmpdir(), "gs-secret-neg-"));
    try {
      writeFileSync(join(dirty, "config.txt"), `token = "${syntheticToken()}"\n`);
      writeFileSync(join(clean, "readme.txt"), "nothing sensitive here\n");
      expect(scanDir(dirty)).toBe(1);
      expect(scanDir(clean)).toBe(0);
    } finally {
      rmSync(dirty, { recursive: true, force: true });
      rmSync(clean, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("contact-data policy scan", () => {
  it("flags emails and phone numbers without echoing them, and allows documented domains", () => {
    // Built at runtime so this source file itself contains no contact-shaped literals.
    const email = ["jane.doe", "hospital.org"].join("@");
    const phone = ["555", "123", "4567"].join("-");
    const allowed = ["user", "example.com"].join("@");
    const text = [`contact: ${email}`, `call ${phone}`, `see ${allowed}`].join("\n");
    const findings = findContactData(text);
    expect(findings).toEqual([
      { rule: "email", line: 1 },
      { rule: "phone", line: 2 },
    ]);
  });

  it("does not flag ordinary numbers, dates or version strings", () => {
    expect(findContactData("version 1.4.5 on 2026-12-09, id A1234, 190392 bytes")).toEqual([]);
  });
});
