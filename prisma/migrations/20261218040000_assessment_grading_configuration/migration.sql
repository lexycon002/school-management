CREATE EXTENSION IF NOT EXISTS "btree_gist";

CREATE TABLE "AssessmentGradingScale" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maximumScore" DECIMAL(8,3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssessmentGradingScale_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssessmentGradingScale_maximumScore_check" CHECK ("maximumScore" > 0)
);

CREATE TABLE "AssessmentGradeBand" (
    "id" TEXT NOT NULL,
    "gradingScaleId" TEXT NOT NULL,
    "minimumScore" DECIMAL(8,3) NOT NULL,
    "maximumScore" DECIMAL(8,3) NOT NULL,
    "code" TEXT NOT NULL,
    "interpretation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssessmentGradeBand_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssessmentGradeBand_score_range_check" CHECK (
        "minimumScore" >= 0 AND "maximumScore" >= "minimumScore"
    ),
    CONSTRAINT "AssessmentGradeBand_no_overlapping_ranges"
        EXCLUDE USING gist (
            "gradingScaleId" WITH =,
            (numrange("minimumScore", "maximumScore", '[]')) WITH &&
        )
);

ALTER TABLE "AcademicSession"
ADD COLUMN "gradingScaleId" TEXT;

ALTER TABLE "Result"
ADD COLUMN "academicSessionId" TEXT,
ADD COLUMN "gradingScaleId" TEXT,
ADD COLUMN "gradingBandId" TEXT,
ADD COLUMN "gradingScaleNameSnapshot" TEXT,
ADD COLUMN "gradingMaximumScoreSnapshot" DECIMAL(8,3),
ADD COLUMN "gradeCodeSnapshot" TEXT,
ADD COLUMN "gradeInterpretationSnapshot" TEXT;

CREATE UNIQUE INDEX "AssessmentGradingScale_name_key"
ON "AssessmentGradingScale"("name");

CREATE INDEX "AssessmentGradingScale_isActive_name_idx"
ON "AssessmentGradingScale"("isActive", "name");

CREATE UNIQUE INDEX "AssessmentGradeBand_gradingScaleId_code_key"
ON "AssessmentGradeBand"("gradingScaleId", "code");

CREATE INDEX "AssessmentGradeBand_gradingScaleId_minimumScore_idx"
ON "AssessmentGradeBand"("gradingScaleId", "minimumScore");

CREATE INDEX "AcademicSession_gradingScaleId_idx"
ON "AcademicSession"("gradingScaleId");

CREATE INDEX "Result_academicSessionId_idx"
ON "Result"("academicSessionId");

CREATE INDEX "Result_gradingScaleId_idx"
ON "Result"("gradingScaleId");

CREATE INDEX "Result_gradingBandId_idx"
ON "Result"("gradingBandId");

CREATE UNIQUE INDEX "Result_studentId_examId_key"
ON "Result"("studentId", "examId");

CREATE UNIQUE INDEX "Result_studentId_assignmentId_key"
ON "Result"("studentId", "assignmentId");

ALTER TABLE "AssessmentGradeBand"
ADD CONSTRAINT "AssessmentGradeBand_gradingScaleId_fkey"
FOREIGN KEY ("gradingScaleId") REFERENCES "AssessmentGradingScale"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AcademicSession"
ADD CONSTRAINT "AcademicSession_gradingScaleId_fkey"
FOREIGN KEY ("gradingScaleId") REFERENCES "AssessmentGradingScale"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Result"
ADD CONSTRAINT "Result_academicSessionId_fkey"
FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id")
ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "Result_gradingScaleId_fkey"
FOREIGN KEY ("gradingScaleId") REFERENCES "AssessmentGradingScale"("id")
ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "Result_gradingBandId_fkey"
FOREIGN KEY ("gradingBandId") REFERENCES "AssessmentGradeBand"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
