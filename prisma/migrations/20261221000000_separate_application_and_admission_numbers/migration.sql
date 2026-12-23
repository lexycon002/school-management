BEGIN;

-- Preflight: fail clearly instead of casting malformed identifiers or duplicate values.
-- This entire migration is transactionally reversible.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" ~ '^FGCI/[0-9]{4}/[0-9]+$'
          AND SPLIT_PART("admissionNumber", '/', 3)::BIGINT >= 2147483646
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: maximum safe FGCI sequence is 2147483645; counter initialization or runtime increment would overflow PostgreSQL INTEGER';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" IS NOT NULL
          AND "admissionNumber" LIKE 'FGCI%'
          AND "admissionNumber" !~ '^FGCI/[0-9]{4}/[0-9]+$'
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: malformed FGCI admission identifier';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" ~ '^FGCI/[0-9]{4}/[0-9]+$'
          AND LENGTH(SPLIT_PART("admissionNumber", '/', 3)) > 10
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: invalid numeric sequence component in FGCI admission identifier';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" ~ '^FGCI/[0-9]{4}/[0-9]+$'
          AND (
              SPLIT_PART("admissionNumber", '/', 2)::INTEGER NOT BETWEEN 1000 AND 9999
              OR SPLIT_PART("admissionNumber", '/', 3)::BIGINT < 1
              OR SPLIT_PART("admissionNumber", '/', 3)::BIGINT > 2147483647
          )
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: invalid year or numeric sequence component in FGCI admission identifier';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" IS NOT NULL
          AND "admissionNumber" LIKE 'STU%'
          AND "admissionNumber" !~ '^STU-[0-9]{4}-[0-9]+$'
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: malformed STU admission identifier';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" ~ '^STU-[0-9]{4}-[0-9]+$'
          AND SPLIT_PART("admissionNumber", '-', 2)::INTEGER NOT BETWEEN 1000 AND 9999
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: invalid year component in STU admission identifier';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" ~ '^STU-[0-9]{4}-[0-9]+$'
          AND LENGTH(SPLIT_PART("admissionNumber", '-', 3)) > 10
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: STU sequence value exceeds supported integer range';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Student"
        WHERE "admissionNumber" ~ '^STU-[0-9]{4}-[0-9]+$'
          AND (
              SPLIT_PART("admissionNumber", '-', 3)::BIGINT > 2147483647
              OR SPLIT_PART("admissionNumber", '-', 3)::BIGINT < 1
          )
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: STU sequence value exceeds supported integer range';
    END IF;

    IF EXISTS (
        SELECT "admissionNumber"
        FROM "public"."Student"
        WHERE "admissionNumber" IS NOT NULL
        GROUP BY "admissionNumber"
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: duplicate final admission numbers';
    END IF;

    IF EXISTS (
        SELECT "admissionNumber"
        FROM "public"."Student"
        WHERE "admissionNumber" IS NOT NULL
          AND "admissionNumber" ~ '^STU-[0-9]{4}-[0-9]+$'
        GROUP BY "admissionNumber"
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: duplicate application references';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_attribute
        WHERE attrelid = '"public"."Student"'::regclass
          AND attname = 'applicationReference'
          AND NOT attisdropped
    ) THEN
        IF EXISTS (
            SELECT 1
            FROM (
                SELECT "applicationReference"
                FROM "public"."Student"
                WHERE "applicationReference" IS NOT NULL
                GROUP BY "applicationReference"
                HAVING COUNT(*) > 1
            ) AS duplicate_application_references
        ) THEN
            RAISE EXCEPTION
                'Migration preflight failed: duplicate application references';
        END IF;
    END IF;
END
$$;

-- Reconciliation guards for reruns and partial migrations.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_attribute
        WHERE attrelid = '"public"."Student"'::regclass
          AND attname = 'applicationReference'
          AND NOT attisdropped
    ) <> EXISTS (
        SELECT 1
        FROM pg_attribute
        WHERE attrelid = '"public"."Student"'::regclass
          AND attname = 'enrollmentYear'
          AND NOT attisdropped
    ) THEN
        RAISE EXCEPTION
            'Migration preflight failed: partial application/admission identifier schema detected';
    END IF;

    IF to_regclass('"public"."ApplicationIdentifierMigrationBackup"') IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_attribute
            WHERE attrelid = to_regclass('"public"."ApplicationIdentifierMigrationBackup"')
              AND attname IN ('studentId', 'originalAdmissionNumber', 'originalApplicationStatus', 'migrationName', 'preservedAt')
              AND NOT attisdropped
            HAVING COUNT(*) = 5
        ) THEN
            RAISE EXCEPTION
                'Migration preflight failed: incomplete ApplicationIdentifierMigrationBackup schema';
        END IF;
    END IF;
END
$$;

ALTER TABLE "public"."Student"
    ADD COLUMN IF NOT EXISTS "applicationReference" TEXT,
    ADD COLUMN IF NOT EXISTS "enrollmentYear" INTEGER,
    ALTER COLUMN "admissionNumber" DROP NOT NULL;

-- Existing application references must never be silently replaced.
DO $$
DECLARE
    conflict_found BOOLEAN;
BEGIN
    EXECUTE
        'SELECT EXISTS (
            SELECT 1
            FROM "public"."Student" AS student
            JOIN "public"."User" AS applicant
              ON applicant."id" = student."userId"
            WHERE applicant."applicationStatus" IN (''PENDING'', ''REJECTED'', ''APPROVED'')
              AND student."applicationReference" IS NOT NULL
              AND (
                  (
                      applicant."applicationStatus" IN (''PENDING'', ''REJECTED'')
                      AND student."admissionNumber" IS NOT NULL
                      AND student."applicationReference" <> student."admissionNumber"
                  )
                  OR (
                      applicant."applicationStatus" = ''APPROVED''
                      AND student."admissionNumber" ~ ''^STU-[0-9]{4}-[0-9]+$''
                      AND student."applicationReference" <> student."admissionNumber"
                  )
              ))'
    INTO conflict_found;

    IF conflict_found THEN
        RAISE EXCEPTION
            'Migration preflight failed: existing applicationReference conflicts with an existing STU identifier';
    END IF;
END
$$;

CREATE SEQUENCE IF NOT EXISTS "public"."StudentApplicationReference_seq"
    AS BIGINT
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    NO CYCLE;

SELECT setval(
    '"public"."StudentApplicationReference_seq"',
    COALESCE(
        GREATEST(
            COALESCE(
                MAX(
                    CASE
                        WHEN "admissionNumber" ~ '^STU-[0-9]{4}-[0-9]+$'
                        THEN SUBSTRING("admissionNumber" FROM '^STU-[0-9]{4}-([0-9]+)$')::BIGINT
                    END
                ),
                0
            ),
            COALESCE(
                MAX(
                    CASE
                        WHEN "applicationReference" ~ '^STU-[0-9]{4}-[0-9]+$'
                        THEN SUBSTRING("applicationReference" FROM '^STU-[0-9]{4}-([0-9]+)$')::BIGINT
                    END
                ),
                0
            )
        ),
        0
    ) + 1,
    false
)
FROM "public"."Student";

-- Preserve every pending/rejected original identifier before changing it.
-- Existing rows are never overwritten; a rerun or partial migration can reuse backups.
CREATE TABLE IF NOT EXISTS "public"."ApplicationIdentifierMigrationBackup" (
    "studentId" TEXT NOT NULL,
    "originalAdmissionNumber" TEXT,
    "originalApplicationStatus" TEXT NOT NULL,
    "migrationName" TEXT NOT NULL,
    "preservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "restoredAt" TIMESTAMP(3),
    CONSTRAINT "ApplicationIdentifierMigrationBackup_pkey"
        PRIMARY KEY ("studentId")
);

ALTER TABLE "public"."ApplicationIdentifierMigrationBackup"
    ADD COLUMN IF NOT EXISTS "restoredAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "ApplicationIdentifierMigrationBackup_migrationName_idx"
    ON "public"."ApplicationIdentifierMigrationBackup"("migrationName");

CREATE INDEX IF NOT EXISTS "ApplicationIdentifierMigrationBackup_originalApplicationStatus_idx"
    ON "public"."ApplicationIdentifierMigrationBackup"("originalApplicationStatus");

INSERT INTO "public"."ApplicationIdentifierMigrationBackup" (
    "studentId",
    "originalAdmissionNumber",
    "originalApplicationStatus",
    "migrationName"
)
SELECT
    student."id",
    student."admissionNumber",
    applicant."applicationStatus"::TEXT,
    '20261221000000_separate_application_and_admission_numbers'
FROM "public"."Student" AS student
JOIN "public"."User" AS applicant
  ON applicant."id" = student."userId"
WHERE applicant."applicationStatus" IN ('PENDING', 'REJECTED')
ON CONFLICT ("studentId") DO NOTHING;

-- A successful rollback leaves a stale marker. A subsequent forward migration
-- reconciles and clears that marker, starting a new migration cycle.
CREATE TABLE IF NOT EXISTS "public"."ApplicationIdentifierMigrationRollbackMarker" (
    "migrationName" TEXT NOT NULL,
    "rollbackCompletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApplicationIdentifierMigrationRollbackMarker_pkey"
        PRIMARY KEY ("migrationName")
);

DELETE FROM "public"."ApplicationIdentifierMigrationRollbackMarker"
WHERE "migrationName" =
    '20261221000000_separate_application_and_admission_numbers';

UPDATE "public"."ApplicationIdentifierMigrationBackup"
SET "restoredAt" = NULL
WHERE "migrationName" =
    '20261221000000_separate_application_and_admission_numbers';

-- Approved FGCI identifiers remain unchanged and receive their enrollment year.
UPDATE "public"."Student" AS student
SET "enrollmentYear" =
    SPLIT_PART(student."admissionNumber", '/', 2)::INTEGER
FROM "public"."User" AS applicant
WHERE applicant."id" = student."userId"
  AND applicant."applicationStatus" = 'APPROVED'
  AND student."admissionNumber" ~ '^FGCI/[0-9]{4}/[0-9]+$';

-- Approved legacy STU identifiers remain unchanged and become application references.
UPDATE "public"."Student" AS student
SET "applicationReference" = student."admissionNumber"
FROM "public"."User" AS applicant
WHERE applicant."id" = student."userId"
  AND applicant."applicationStatus" = 'APPROVED'
  AND student."admissionNumber" ~ '^STU-[0-9]{4}-[0-9]+$'
  AND student."applicationReference" IS NULL;

-- Pending/rejected STU identifiers are copied exactly to applicationReference.
UPDATE "public"."Student" AS student
SET "applicationReference" = student."admissionNumber"
FROM "public"."User" AS applicant
WHERE applicant."id" = student."userId"
  AND applicant."applicationStatus" IN ('PENDING', 'REJECTED')
  AND student."admissionNumber" ~ '^STU-[0-9]{4}-[0-9]+$'
  AND (
      student."applicationReference" IS NULL
      OR student."applicationReference" = student."admissionNumber"
  );

-- LEGACY and other non-STU pending/rejected identifiers receive a tracking reference
-- while preserving the original value in ApplicationIdentifierMigrationBackup.
UPDATE "public"."Student" AS student
SET "applicationReference" =
    'STU-' ||
    TO_CHAR(applicant."createdAt" AT TIME ZONE 'UTC', 'YYYY') ||
    '-' ||
    LPAD(
        NEXTVAL('"public"."StudentApplicationReference_seq"')::TEXT,
        6,
        '0'
    )
FROM "public"."User" AS applicant
WHERE applicant."id" = student."userId"
  AND applicant."applicationStatus" IN ('PENDING', 'REJECTED')
  AND student."applicationReference" IS NULL;

UPDATE "public"."Student" AS student
SET "admissionNumber" = NULL
FROM "public"."User" AS applicant
WHERE applicant."id" = student."userId"
  AND applicant."applicationStatus" IN ('PENDING', 'REJECTED');

CREATE UNIQUE INDEX IF NOT EXISTS "Student_applicationReference_key"
    ON "public"."Student"("applicationReference");

CREATE TABLE IF NOT EXISTS "public"."AdmissionNumberCounter" (
    "enrollmentYear" INTEGER NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "AdmissionNumberCounter_pkey" PRIMARY KEY ("enrollmentYear")
);

INSERT INTO "public"."AdmissionNumberCounter" ("enrollmentYear", "nextNumber")
SELECT
    admission_numbers."enrollmentYear",
    MAX(admission_numbers."number") + 1
FROM (
    SELECT
        SPLIT_PART(student."admissionNumber", '/', 2)::INTEGER AS "enrollmentYear",
        SPLIT_PART(student."admissionNumber", '/', 3)::INTEGER AS "number"
    FROM "public"."Student" AS student
    JOIN "public"."User" AS applicant
      ON applicant."id" = student."userId"
    WHERE applicant."applicationStatus" = 'APPROVED'
      AND student."admissionNumber" ~ '^FGCI/[0-9]{4}/[0-9]+$'
) AS admission_numbers
GROUP BY admission_numbers."enrollmentYear"
ON CONFLICT ("enrollmentYear") DO UPDATE
SET "nextNumber" = GREATEST(
    "AdmissionNumberCounter"."nextNumber",
    EXCLUDED."nextNumber"
);

COMMIT;
