import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN = [
  /from\s+["'](convex|react|react-dom|next|@clerk|@convex-dev)(\/[^"']*)?["']/,
  /from\s+["'](\.\.\/)+(convex|app|components)(\/[^"']*)?["']/,
  /from\s+["']@\/(convex|app|components)(\/[^"']*)?["']/,
  /require\(\s*["'](convex|react|next|@clerk|@convex-dev)/,
];

/** True when the source text imports UI, Convex or provider packages. */
function findForbiddenImports(text: string): boolean {
  return FORBIDDEN.some((pattern) => pattern.test(text));
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

describe("domain layer independence rule (positive and negative controls)", () => {
  it("flags imports of UI, Convex, auth and provider packages", () => {
    const violations = [
      'import { useQuery } from "convex/react";',
      'import { v } from "convex/values";',
      'import React from "react";',
      'import { headers } from "next/headers";',
      'import { auth } from "@clerk/nextjs/server";',
      'import { WorkflowManager } from "@convex-dev/workflow";',
      'import { api } from "../convex/_generated/api";',
      'import { Table } from "../../components/table";',
      'import { x } from "@/app/page";',
    ];
    for (const line of violations) expect(findForbiddenImports(line), line).toBe(true);
  });

  it("allows pure imports", () => {
    const allowed = [
      'import { parse } from "csv-parse/browser/esm/sync";',
      'import { z } from "zod";',
      'import { sha256Hex } from "../hash";',
      'import { ROLES } from "./authz";',
      'import { createHash } from "node:crypto";',
    ];
    for (const line of allowed) expect(findForbiddenImports(line), line).toBe(false);
  });
});

/** Modules the foundation depends on. Their disappearance must fail, never silently pass. */
const REQUIRED_DOMAIN_FILES = [
  "domain/authz.ts",
  "domain/dates.ts",
  "domain/hash.ts",
  "domain/identity.ts",
  "domain/values.ts",
  "domain/roster/columns.ts",
  "domain/roster/parse.ts",
  "domain/roster/summary.ts",
  "domain/roster/website.ts",
];

describe("domain layer independence", () => {
  it("the domain layer exists, is not empty, and contains the required modules", () => {
    expect(existsSync("domain"), "domain/ directory is missing").toBe(true);
    const files = sourceFiles("domain").map((file) => file.replaceAll("\\", "/"));
    expect(files.length, "domain/ contains no source files").toBeGreaterThanOrEqual(
      REQUIRED_DOMAIN_FILES.length,
    );
    for (const required of REQUIRED_DOMAIN_FILES) expect(files, required).toContain(required);
  });

  it("domain/ imports nothing from UI, Convex or provider packages", () => {
    const offenders = sourceFiles("domain").filter((file) =>
      findForbiddenImports(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
