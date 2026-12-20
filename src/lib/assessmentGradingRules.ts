export type AssessmentGradeBandInput = {
  id?: string;
  minimumScore: number;
  maximumScore: number;
  code: string;
  interpretation: string;
};

export type GradingScaleValidation = {
  valid: boolean;
  error?: string;
  sortedBands: AssessmentGradeBandInput[];
};

const maximumScorePrecision = 3;
const westAfricaDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getWestAfricaDateKey(date: Date): string {
  const parts = westAfricaDateFormatter.formatToParts(date);
  const getPart = (type: string): string => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new Error(`Could not format the ${type} part of a WAT date.`);
    }
    return value;
  };

  return `${getPart("year")}-${getPart("month")}-${getPart("day")}`;
}

function isSupportedPrecision(value: number): boolean {
  const scaled = value * 10 ** maximumScorePrecision;
  return Math.abs(scaled - Math.round(scaled)) < 1e-8;
}

export function normalizeGradeCode(code: string): string {
  return code.trim().toLocaleUpperCase();
}

export function validateGradingBands(
  bands: readonly AssessmentGradeBandInput[],
  scoringMaximum: number,
  requireCoverage: boolean
): GradingScaleValidation {
  const sortedBands = [...bands].sort(
    (left, right) =>
      left.minimumScore - right.minimumScore ||
      left.maximumScore - right.maximumScore
  );
  const invalid = (error: string): GradingScaleValidation => ({
    valid: false,
    error,
    sortedBands,
  });

  if (
    !Number.isFinite(scoringMaximum) ||
    !Number.isInteger(scoringMaximum) ||
    scoringMaximum <= 0
  ) {
    return invalid("The scoring maximum must be a positive whole number.");
  }
  if (bands.length === 0) {
    return requireCoverage
      ? invalid("Add at least one grade band before activating the scale.")
      : { valid: true, sortedBands };
  }

  const codes = new Set<string>();
  for (const band of sortedBands) {
    const code = normalizeGradeCode(band.code);
    if (!code) {
      return invalid("Every grade band needs a grade code.");
    }
    if (codes.has(code)) {
      return invalid("Grade codes must be unique within a grading scale.");
    }
    codes.add(code);

    if (!band.interpretation.trim()) {
      return invalid("Every grade band needs an interpretation.");
    }
    if (
      !Number.isFinite(band.minimumScore) ||
      !Number.isFinite(band.maximumScore) ||
      !isSupportedPrecision(band.minimumScore) ||
      !isSupportedPrecision(band.maximumScore)
    ) {
      return invalid("Scores must be valid numbers with at most three decimal places.");
    }
    if (
      band.minimumScore < 0 ||
      band.maximumScore > scoringMaximum
    ) {
      return invalid("Grade-band boundaries must be within the scoring range.");
    }
    if (band.minimumScore > band.maximumScore) {
      return invalid("A grade band's minimum score cannot exceed its maximum.");
    }
  }

  for (let index = 1; index < sortedBands.length; index += 1) {
    if (sortedBands[index].minimumScore <= sortedBands[index - 1].maximumScore) {
      return invalid("Grade-band score ranges must not overlap.");
    }
  }

  if (!requireCoverage) {
    return { valid: true, sortedBands };
  }

  if (sortedBands[0].minimumScore !== 0) {
    return invalid("The active scale must start at 0.");
  }
  if (sortedBands[sortedBands.length - 1].maximumScore !== scoringMaximum) {
    return invalid("The active scale must end at the configured scoring maximum.");
  }

  for (let index = 1; index < sortedBands.length; index += 1) {
    const previousMaximumInteger = Math.floor(
      sortedBands[index - 1].maximumScore
    );
    const nextMinimumInteger = Math.ceil(sortedBands[index].minimumScore);
    if (nextMinimumInteger > previousMaximumInteger + 1) {
      return invalid("The active scale has a gap between grade bands.");
    }
  }

  return { valid: true, sortedBands };
}

export function getGradeBandForScore(
  score: number,
  bands: readonly AssessmentGradeBandInput[]
): AssessmentGradeBandInput | null {
  if (!Number.isFinite(score) || score < 0) {
    return null;
  }

  return (
    bands.find(
      (band) =>
        score >= band.minimumScore && score <= band.maximumScore
    ) ?? null
  );
}
