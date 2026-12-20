import { describe, expect, it } from "vitest";
import {
  toSchoolGradeSelectOptions,
  toStudentRegistrationGradeOptions,
} from "./studentRegistrationGrades";

describe("toSchoolGradeSelectOptions", () => {
  it("shows all six standard levels while retaining only real database IDs", () => {
    expect(
      toSchoolGradeSelectOptions([
        { id: 21, level: 1, isActive: true },
        { id: 22, level: 2, isActive: false },
        { id: 26, level: 6, isActive: true },
        { id: 99, level: 7, isActive: true },
      ])
    ).toEqual([
      { id: 21, level: 1, label: "JSS1", isActive: true },
      { id: 22, level: 2, label: "JSS2", isActive: false },
      { id: null, level: 3, label: "JSS3", isActive: false },
      { id: null, level: 4, label: "SS1", isActive: false },
      { id: null, level: 5, label: "SS2", isActive: false },
      { id: 26, level: 6, label: "SS3", isActive: true },
    ]);
  });
});

describe("toStudentRegistrationGradeOptions", () => {
  it("uses the six standard labels while preserving database IDs", () => {
    expect(
      toStudentRegistrationGradeOptions([
        { id: 64, level: 6 },
        { id: 21, level: 1 },
        { id: 22, level: 2 },
        { id: 23, level: 3 },
        { id: 24, level: 4 },
        { id: 25, level: 5 },
      ])
    ).toEqual([
      { id: 64, label: "SS3" },
      { id: 21, label: "JSS1" },
      { id: 22, label: "JSS2" },
      { id: 23, label: "JSS3" },
      { id: 24, label: "SS1" },
      { id: 25, label: "SS2" },
    ]);
  });

  it("omits Grade levels outside the supported registration levels", () => {
    expect(
      toStudentRegistrationGradeOptions([
        { id: 71, level: 7 },
        { id: 11, level: 1 },
      ])
    ).toEqual([{ id: 11, label: "JSS1" }]);
  });
});
