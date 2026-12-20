import { describe, expect, it } from "vitest";
import {
  getWestAfricaDateKey,
  getGradeBandForScore,
  validateGradingBands,
  type AssessmentGradeBandInput,
} from "./assessmentGradingRules";

const exampleBands: AssessmentGradeBandInput[] = [
  { minimumScore: 75, maximumScore: 100, code: "A1", interpretation: "Excellent" },
  { minimumScore: 70, maximumScore: 74, code: "B2", interpretation: "Very Good" },
  { minimumScore: 65, maximumScore: 69, code: "B3", interpretation: "Good" },
  { minimumScore: 60, maximumScore: 64, code: "C4", interpretation: "Credit" },
  { minimumScore: 55, maximumScore: 59, code: "C5", interpretation: "Credit" },
  { minimumScore: 50, maximumScore: 54, code: "C6", interpretation: "Credit" },
  { minimumScore: 45, maximumScore: 49, code: "D7", interpretation: "Pass" },
  { minimumScore: 40, maximumScore: 44, code: "E8", interpretation: "Pass" },
  { minimumScore: 0, maximumScore: 39, code: "F9", interpretation: "Fail" },
];

describe("getWestAfricaDateKey", () => {
  it("uses the WAT calendar date across UTC midnight", () => {
    expect(getWestAfricaDateKey(new Date("2026-08-31T23:30:00.000Z"))).toBe(
      "2026-09-01"
    );
  });
});

describe("validateGradingBands", () => {
  it("accepts a complete scale regardless of input order", () => {
    const result = validateGradingBands(exampleBands, 100, true);

    expect(result.valid).toBe(true);
    expect(result.sortedBands[0].code).toBe("F9");
    expect(result.sortedBands.at(-1)?.code).toBe("A1");
  });

  it("rejects overlapping ranges", () => {
    const result = validateGradingBands(
      [
        { minimumScore: 0, maximumScore: 60, code: "C", interpretation: "Pass" },
        { minimumScore: 60, maximumScore: 100, code: "A", interpretation: "Good" },
      ],
      100,
      false
    );

    expect(result).toMatchObject({
      valid: false,
      error: "Grade-band score ranges must not overlap.",
    });
  });

  it("rejects gaps and an incomplete maximum when activating a scale", () => {
    const missingRange = exampleBands.filter((band) => band.code !== "E8");
    expect(validateGradingBands(missingRange, 100, true).error).toBe(
      "The active scale has a gap between grade bands."
    );

    expect(validateGradingBands(exampleBands, 101, true).error).toBe(
      "The active scale must end at the configured scoring maximum."
    );
  });

  it("rejects duplicate codes without regard to case", () => {
    const result = validateGradingBands(
      [
        { minimumScore: 0, maximumScore: 49, code: "pass", interpretation: "Pass" },
        { minimumScore: 50, maximumScore: 100, code: "PASS", interpretation: "Good" },
      ],
      100,
      false
    );

    expect(result.error).toBe("Grade codes must be unique within a grading scale.");
  });

  it("accepts decimal boundaries and maps decimal scores", () => {
    const bands: AssessmentGradeBandInput[] = [
      { minimumScore: 0, maximumScore: 39.99, code: "F", interpretation: "Fail" },
      { minimumScore: 40, maximumScore: 74.99, code: "C", interpretation: "Credit" },
      { minimumScore: 75, maximumScore: 100, code: "A", interpretation: "Excellent" },
    ];

    expect(validateGradingBands(bands, 100, true).valid).toBe(true);
    expect(getGradeBandForScore(74.5, bands)?.code).toBe("C");
    expect(getGradeBandForScore(100.1, bands)).toBeNull();
  });

  it("allows incomplete draft scales but still enforces bounds and score order", () => {
    expect(
      validateGradingBands(
        [{ minimumScore: 0, maximumScore: 40, code: "F", interpretation: "Fail" }],
        100,
        false
      ).valid
    ).toBe(true);

    expect(
      validateGradingBands(
        [{ minimumScore: 50, maximumScore: 40, code: "X", interpretation: "Invalid" }],
        100,
        false
      ).error
    ).toBe("A grade band's minimum score cannot exceed its maximum.");
  });
});
