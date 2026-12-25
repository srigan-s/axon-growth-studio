import { describe, expect, it } from "vitest";
import { MAX_FETCHES_PER_RUN, MAX_SEARCHES_PER_RUN } from "../domain/research/budget";
import { SYSTEM_PROMPT, userPrompt } from "../domain/research/prompt";

describe("research prompt", () => {
  it("states the unchanged tool limits", () => {
    expect(SYSTEM_PROMPT).toContain(`at most ${MAX_SEARCHES_PER_RUN} searches`);
    expect(SYSTEM_PROMPT).toContain(`${MAX_FETCHES_PER_RUN} fetches`);
  });

  it("requires fetching the cited page and a verbatim excerpt", () => {
    expect(SYSTEM_PROMPT).toMatch(/Fetch before you cite/);
    expect(SYSTEM_PROMPT).toMatch(/word for word/);
  });

  it("separates parent-system evidence from ACO and participant evidence", () => {
    expect(SYSTEM_PROMPT).toMatch(/parent or health system/);
    expect(SYSTEM_PROMPT).toMatch(/participant organization/);
  });

  it("communicates the qualification requirements and permits insufficient evidence", () => {
    expect(SYSTEM_PROMPT).toMatch(/evidenceDate within the last 12 months/);
    expect(SYSTEM_PROMPT).toMatch(
      /never choose a signal, date or confidence to make a finding qualify/i,
    );
    expect(SYSTEM_PROMPT).toMatch(/Insufficient evidence is a valid and expected result/);
  });

  it("separates a reported measure, a documented burden and an unsupported inference", () => {
    expect(SYSTEM_PROMPT).toContain('"reported_measure"');
    expect(SYSTEM_PROMPT).toContain('"documented_need"');
    expect(SYSTEM_PROMPT).toMatch(/A performance gap alone never counts as operational need/);
    expect(SYSTEM_PROMPT).toMatch(/unsupported inference about purchasing intent/);
    expect(SYSTEM_PROMPT).toContain('"evidenceNature":"documented_need|reported_measure|other"');
  });

  it("requires the source, not the statement, to name the ACO or participant", () => {
    expect(SYSTEM_PROMPT).toMatch(
      /must appear in the cited source's URL or in the verbatim excerpt/,
    );
    expect(SYSTEM_PROMPT).toMatch(/page title, your statement or a disclaimer does not count/);
    expect(SYSTEM_PROMPT).toMatch(/first-party website alone does not count/);
    expect(SYSTEM_PROMPT).toMatch(/names the organization alongside the finding/);
    expect(SYSTEM_PROMPT).not.toMatch(/title, URL or excerpt/);
    expect(SYSTEM_PROMPT).toMatch(/does not count/);
  });

  it("keeps the JSON answer contract", () => {
    expect(SYSTEM_PROMPT).toContain('"findings":[{"kind":"fact|inference|hypothesis"');
    expect(SYSTEM_PROMPT).toContain("findingIds refer to findings by position");
  });

  it("still builds a user prompt from the CMS identity", () => {
    const text = userPrompt({
      externalId: "A1033",
      name: "Advocate Health Enterprise ACO",
      states: ["IL"],
      track: "enhanced",
      participantNames: ["EXAMPLE CLINIC LLC"],
      knownFacts: [],
      unknownDimensions: ["need"],
      today: "2026-12-21",
    });
    expect(text).toContain("A1033");
    expect(text).toContain("EXAMPLE CLINIC LLC");
  });
});
