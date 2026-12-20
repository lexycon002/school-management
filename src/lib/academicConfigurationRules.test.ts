import { describe, expect, it } from "vitest";
import {
  academicSessionOverlaps,
  isAcademicDateRangeValid,
  termIsWithinSession,
} from "./academicConfigurationRules";

describe("academic configuration rules", () => {
  it("requires the session end date to be after its start date", () => {
    expect(isAcademicDateRangeValid("2026-09-01", "2027-06-30")).toBe(true);
    expect(isAcademicDateRangeValid("2026-09-01", "2026-09-01")).toBe(false);
    expect(isAcademicDateRangeValid("2027-06-30", "2026-09-01")).toBe(false);
  });

  it("rejects overlapping inclusive academic session date ranges", () => {
    const sessions = [{ startDate: "2026-09-01", endDate: "2027-06-30" }];

    expect(
      academicSessionOverlaps("2027-06-30", "2028-06-30", sessions)
    ).toBe(true);
    expect(
      academicSessionOverlaps("2027-07-01", "2028-06-30", sessions)
    ).toBe(false);
  });

  it("requires terms to fit within the session and have a valid date range", () => {
    expect(
      termIsWithinSession(
        "2026-09-01",
        "2026-12-15",
        "2026-09-01",
        "2027-06-30"
      )
    ).toBe(true);
    expect(
      termIsWithinSession(
        "2026-08-31",
        "2026-12-15",
        "2026-09-01",
        "2027-06-30"
      )
    ).toBe(false);
  });
});
