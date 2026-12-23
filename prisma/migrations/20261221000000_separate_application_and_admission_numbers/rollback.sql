BEGIN;

-- Run only against a verified disposable/restore target before rollback finalization.
-- This procedure restores only records that still have their original status.
-- It never restores records that have since been approved or otherwise changed.

CREATE TABLE IF NOT EXISTS "public"."ApplicationIdentifierMigrationRollbackMarker" (
    "migrationName" TEXT NOT NULL,
    "rollbackCompletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApplicationIdentifierMigrationRollbackMarker_pkey"
        PRIMARY KEY ("migrationName")
);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "public"."ApplicationIdentifierMigrationRollbackMarker"
        WHERE "migrationName" =
            '20261221000000_separate_application_and_admission_numbers'
    ) THEN
        RAISE EXCEPTION
            'Rollback rejected: this migration has already been rolled back';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."ApplicationIdentifierMigrationBackup"
        WHERE "migrationName" =
            '20261221000000_separate_application_and_admission_numbers'
          AND "restoredAt" IS NOT NULL
    ) THEN
        RAISE EXCEPTION
            'Rollback rejected: this migration has already been rolled back';
    END IF;
END
$$;

UPDATE "public"."Student" AS student
SET
    "applicationReference" = NULL,
    "admissionNumber" = backup."originalAdmissionNumber"
FROM "public"."ApplicationIdentifierMigrationBackup" AS backup
JOIN "public"."User" AS applicant
  ON applicant."id" = (
      SELECT "userId"
      FROM "public"."Student" AS linked_student
      WHERE linked_student."id" = backup."studentId"
  )
WHERE backup."studentId" = student."id"
  AND backup."migrationName" =
      '20261221000000_separate_application_and_admission_numbers'
  AND backup."restoredAt" IS NULL
  AND applicant."applicationStatus"::TEXT = backup."originalApplicationStatus"
  AND applicant."applicationStatus" IN ('PENDING', 'REJECTED')
  AND student."admissionNumber" IS NULL;

UPDATE "public"."ApplicationIdentifierMigrationBackup" AS backup
SET "restoredAt" = CURRENT_TIMESTAMP
FROM "public"."User" AS applicant
JOIN "public"."Student" AS student
  ON student."userId" = applicant."id"
WHERE backup."studentId" = student."id"
  AND backup."migrationName" =
      '20261221000000_separate_application_and_admission_numbers'
  AND backup."restoredAt" IS NULL
  AND applicant."applicationStatus"::TEXT = backup."originalApplicationStatus"
  AND applicant."applicationStatus" IN ('PENDING', 'REJECTED')
  AND student."admissionNumber" IS NOT NULL;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" IS NULL
    ) THEN
        RAISE EXCEPTION
            'Rollback safety check failed: a Student would remain without an admissionNumber';
    END IF;
END
$$;

ALTER TABLE "public"."Student"
    ALTER COLUMN "admissionNumber" SET NOT NULL,
    DROP COLUMN "applicationReference",
    DROP COLUMN "enrollmentYear";

DROP TABLE "public"."AdmissionNumberCounter";
DROP SEQUENCE "public"."StudentApplicationReference_seq";

-- Do not drop ApplicationIdentifierMigrationBackup until restore is verified.
INSERT INTO "public"."ApplicationIdentifierMigrationRollbackMarker" (
    "migrationName"
)
VALUES ('20261221000000_separate_application_and_admission_numbers')
ON CONFLICT ("migrationName") DO NOTHING;

COMMIT;
