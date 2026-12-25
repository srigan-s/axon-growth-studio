import { describe, expect, it } from "vitest";
import { hubStatus } from "../domain/outreach/hubStatus";

describe("hubStatus", () => {
  it("maps each server state", () => {
    expect(hubStatus("approved")).toBe("approved");
    expect(hubStatus("stale")).toBe("stale");
    expect(hubStatus("none")).toBe("review");
    expect(hubStatus("unchecked")).toBe("unchecked");
  });
  it("never treats a missing or unknown state as approved", () => {
    expect(hubStatus(undefined)).toBe("unchecked");
    expect(hubStatus("approvd" as never)).toBe("unchecked");
  });
});
