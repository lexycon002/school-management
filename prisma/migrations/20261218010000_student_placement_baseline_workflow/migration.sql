BEGIN;

CREATE TYPE "StudentPlacementBaselineRunStatus" AS ENUM (
    'PREPARED',
    'RUNNING',
    'FAILED',
    'COMPLETED'
);

CREATE TYPE "StudentPlacementBaselineFailureKind" AS ENUM (
    'DATABASE',
    'SESSION',
    'VALIDATION'
);

CREATE TYPE "StudentPlacementBaselineCreationMethod" AS ENUM (
    'INDIVIDUAL',
    'CLASS',
    'GRADE',
    'ALL'
);

ALTER TABLE "StudentPlacementBaselineRun"
    DROP CONSTRAINT "StudentPlacementBaselineRun_academicSessionId_key";

ALTER TABLE "StudentPlacementBaselineRun"
    ADD COLUMN "operationKey" TEXT,
    ADD COLUMN "creationMethod" "StudentPlacementBaselineCreationMethod",
    ADD COLUMN "scopeId" TEXT,
    ADD COLUMN "failedBatchCount" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "status" "StudentPlacementBaselineRunStatus" NOT NULL DEFAULT 'PREPARED',
    ADD COLUMN "executionToken" TEXT,
    ADD COLUMN "executionLeaseUntil" TIMESTAMP(3),
    ADD COLUMN "lastFailedBatchCandidateCount" INTEGER,
    ADD COLUMN "lastFailedBatchKind" "StudentPlacementBaselineFailureKind",
    ADD COLUMN "lastFailedBatchCode" TEXT,
    ADD COLUMN "lastFailedBatchMessage" TEXT,
    ADD COLUMN "lastFailedBatchRetryable" BOOLEAN,
    ADD COLUMN "lastFailedBatchAt" TIMESTAMP(3);

UPDATE "StudentPlacementBaselineRun"
SET "status" = CASE WHEN "completedAt" IS NOT NULL THEN 'COMPLETED'::"StudentPlacementBaselineRunStatus" ELSE 'PREPARED'::"StudentPlacementBaselineRunStatus" END,
    "creationMethod" = 'ALL',
    "operationKey" = "academicSessionId" || ':' || "cutoverDate"::TEXT || ':ALL';

ALTER TABLE "StudentPlacementBaselineRun"
    ALTER COLUMN "operationKey" SET NOT NULL,
    ALTER COLUMN "creationMethod" SET NOT NULL,
    ADD CONSTRAINT "StudentPlacementBaselineRun_operationKey_key" UNIQUE ("operationKey");

CREATE INDEX "StudentPlacementBaselineRun_academicSessionId_createdAt_idx"
    ON "StudentPlacementBaselineRun"("academicSessionId", "createdAt");

ALTER TABLE "StudentPlacementBaselineRun"
    DROP CONSTRAINT "StudentPlacementBaselineRun_counts_check",
    ADD CONSTRAINT "StudentPlacementBaselineRun_counts_check"
        CHECK (
            "eligibleCount" >= 0
            AND "databaseFailureCount" >= 0
            AND "failedBatchCount" >= 0
            AND "batchCount" >= 0
        ),
    ADD CONSTRAINT "StudentPlacementBaselineRun_status_lease_check"
        CHECK (
            (
                "status" = 'RUNNING'
                AND "executionToken" IS NOT NULL
                AND "executionLeaseUntil" IS NOT NULL
                AND "completedAt" IS NULL
            )
            OR (
                "status" IN ('PREPARED', 'FAILED')
                AND "executionToken" IS NULL
                AND "executionLeaseUntil" IS NULL
                AND "completedAt" IS NULL
            )
            OR (
                "status" = 'COMPLETED'
                AND "executionToken" IS NULL
                AND "executionLeaseUntil" IS NULL
                AND "completedAt" IS NOT NULL
            )
        ),
    ADD CONSTRAINT "StudentPlacementBaselineRun_last_failure_check"
        CHECK (
            (
                "failedBatchCount" = 0
                AND "lastFailedBatchCandidateCount" IS NULL
                AND "lastFailedBatchKind" IS NULL
                AND "lastFailedBatchCode" IS NULL
                AND "lastFailedBatchMessage" IS NULL
                AND "lastFailedBatchRetryable" IS NULL
                AND "lastFailedBatchAt" IS NULL
            )
            OR (
                "failedBatchCount" > 0
                AND "lastFailedBatchCandidateCount" IS NOT NULL
                AND "lastFailedBatchCandidateCount" >= 0
                AND "lastFailedBatchKind" IS NOT NULL
                AND "lastFailedBatchCode" IS NOT NULL
                AND "lastFailedBatchMessage" IS NOT NULL
                AND "lastFailedBatchRetryable" IS NOT NULL
                AND "lastFailedBatchAt" IS NOT NULL
            )
        );

ALTER TABLE "StudentPlacementBaselineCandidate"
    ADD COLUMN "targetClassId" INTEGER,
    ADD COLUMN "targetGradeId" INTEGER,
    ADD COLUMN "sourceClassId" INTEGER,
    ADD COLUMN "sourceGradeId" INTEGER,
    ADD CONSTRAINT "StudentPlacementBaselineCandidate_targetClassId_targetGradeId_fkey"
        FOREIGN KEY ("targetClassId", "targetGradeId")
        REFERENCES "Class"("id", "gradeId")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "StudentPlacementBaselineCandidate_targetClassGrade_pair_check"
        CHECK (("targetClassId" IS NULL) = ("targetGradeId" IS NULL)),
    ADD CONSTRAINT "StudentPlacementBaselineCandidate_sourceClassGrade_pair_check"
        CHECK (("sourceClassId" IS NULL) = ("sourceGradeId" IS NULL));

UPDATE "StudentPlacementBaselineCandidate" AS candidate
SET "sourceClassId" = student."classId",
    "sourceGradeId" = student."gradeId"
FROM "Student" AS student
WHERE student."id" = candidate."studentId";

CREATE INDEX "StudentPlacementBaselineCandidate_targetClassId_targetGradeId_idx"
    ON "StudentPlacementBaselineCandidate"("targetClassId", "targetGradeId");

COMMIT;
