export type StudentRegistrationGradeRecord = {
  id: number;
  level: number;
};

export type StudentRegistrationGradeOption = {
  id: number;
  label: string;
};

export type SchoolGradeSelectOption = {
  id: number | null;
  level: number;
  label: string;
  isActive: boolean;
};

type SchoolGradeSelectRecord = {
  id: number;
  level: number;
  isActive?: boolean;
};

export const schoolGradeLevels = [
  { level: 1, label: "JSS1" },
  { level: 2, label: "JSS2" },
  { level: 3, label: "JSS3" },
  { level: 4, label: "SS1" },
  { level: 5, label: "SS2" },
  { level: 6, label: "SS3" },
] as const;

export const studentRegistrationGradeLevels = schoolGradeLevels.map(
  ({ level }) => level
);

export function getSchoolGradeLabel(level: number): string | undefined {
  return schoolGradeLevels.find((grade) => grade.level === level)?.label;
}

export function toSchoolGradeSelectOptions(
  grades: readonly SchoolGradeSelectRecord[]
): SchoolGradeSelectOption[] {
  const gradesByLevel = new Map(grades.map((grade) => [grade.level, grade]));

  return schoolGradeLevels.map(({ level, label }) => {
    const grade = gradesByLevel.get(level);
    return {
      id: grade?.id ?? null,
      level,
      label,
      isActive: grade ? (grade.isActive ?? true) : false,
    };
  });
}

export function toStudentRegistrationGradeOptions(
  grades: readonly StudentRegistrationGradeRecord[]
): StudentRegistrationGradeOption[] {
  return grades.flatMap(({ id, level }) => {
    const label = getSchoolGradeLabel(level);
    return label ? [{ id, label }] : [];
  });
}
