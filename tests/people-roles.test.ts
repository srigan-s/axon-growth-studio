import { describe, expect, it } from "vitest";
import { classifyRole, isBeaconRelevantFunction } from "../domain/people/roles";

describe("classifyRole", () => {
  it.each([
    ["Medical Director", "clinical"],
    ["Chief Medical Officer", "clinical"],
    ["Quality Assurance/Improvement Officer", "clinical"],
    ["ACO Executive", "executive"],
    ["President", "executive"],
    ["Chief Executive Officer", "executive"],
    ["Director of Performance and Analytics", "operational"],
    ["Vice President, Population Health", "operational"],
    ["Chief Operating Officer", "operational"],
    ["Compliance Officer", "other"],
    ["Executive Assistant to the President", "other"],
    ["Vice President of Marketing", "other"],
  ] as const)("%s is %s", (title, category) => {
    expect(classifyRole(title)).toBe(category);
  });
});

describe("isBeaconRelevantFunction", () => {
  it("matches Beacon functions and never an excluded role", () => {
    expect(isBeaconRelevantFunction("Director of Population Health")).toBe(true);
    expect(isBeaconRelevantFunction("Compliance Officer")).toBe(false);
    expect(isBeaconRelevantFunction("Quality Assistant")).toBe(false);
    expect(isBeaconRelevantFunction("Vice President of Marketing")).toBe(false);
  });
});
