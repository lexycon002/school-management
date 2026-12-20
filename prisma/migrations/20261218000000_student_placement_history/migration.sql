BEGIN;

CREATE EXTENSION IF NOT EXISTS "btree_gist";

CREATE TYPE "StudentPlacementChangeType" AS ENUM (
    'INITIAL',
    'PROMOTION',
    'TRANSFER',
    'REPEAT',
    'CORRECTION',
    'BASELINE',
    'HISTORICAL'
);

CREATE UNIQUE INDEX "Class_id_gradeId_key" ON "Class"("id", "gradeId");

-- Replace the single-column Prisma FK with the matching composite relation.
ALTER TABLE "Student"
    DROP CONSTRAINT "Student_classId_fkey";

ALTER TABLE "Student"
    ADD CONSTRAINT "Student_classId_gradeId_fkey"
    FOREIGN KEY ("classId", "gradeId") REFERENCES "Class"("id", "gradeId")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "StudentPlacement" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "academicSessionId" TEXT NOT NULL,
    "classId" INTEGER NOT NULL,
    "gradeId" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "changeType" "StudentPlacementChangeType" NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "closedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentPlacement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StudentPlacement_date_range_check"
        CHECK ("endDate" IS NULL OR "endDate" > "startDate"),
    CONSTRAINT "StudentPlacement_closedBy_requires_endDate_check"
        CHECK ("closedById" IS NULL OR "endDate" IS NOT NULL),
    CONSTRAINT "StudentPlacement_studentId_fkey"
        FOREIGN KEY ("studentId") REFERENCES "Student"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StudentPlacement_academicSessionId_fkey"
        FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StudentPlacement_classId_gradeId_fkey"
        FOREIGN KEY ("classId", "gradeId") REFERENCES "Class"("id", "gradeId")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StudentPlacement_createdById_fkey"
        FOREIGN KEY ("createdById") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StudentPlacement_closedById_fkey"
        FOREIGN KEY ("closedById") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "StudentPlacement_studentId_academicSessionId_startDate_idx"
    ON "StudentPlacement"("studentId", "academicSessionId", "startDate");
CREATE INDEX "StudentPlacement_academicSessionId_classId_idx"
    ON "StudentPlacement"("academicSessionId", "classId");
CREATE INDEX "StudentPlacement_classId_gradeId_idx"
    ON "StudentPlacement"("classId", "gradeId");
CREATE INDEX "StudentPlacement_createdById_idx"
    ON "StudentPlacement"("createdById");
CREATE INDEX "StudentPlacement_closedById_idx"
    ON "StudentPlacement"("closedById");

CREATE UNIQUE INDEX "StudentPlacement_one_current_per_student_key"
    ON "StudentPlacement"("studentId")
    WHERE "endDate" IS NULL;

CREATE UNIQUE INDEX "StudentPlacement_one_baseline_per_student_session_key"
    ON "StudentPlacement"("studentId", "academicSessionId")
    WHERE "changeType" = 'BASELINE';

ALTER TABLE "StudentPlacement"
    ADD CONSTRAINT "StudentPlacement_no_overlapping_periods"
    EXCLUDE USING gist (
        "studentId" WITH =,
        daterange("startDate", "endDate", '[)') WITH &&
    );

CREATE FUNCTION "validate_student_placement_session_dates"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    session_start DATE;
    session_end DATE;
    actor_role TEXT;
    actor_is_active BOOLEAN;
    actor_application_status TEXT;
    validate_closer BOOLEAN := false;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW."createdById" IS DISTINCT FROM OLD."createdById" THEN
            RAISE EXCEPTION 'A placement creator cannot be changed.'
                USING ERRCODE = 'check_violation';
        END IF;
        IF OLD."closedById" IS NOT NULL
           AND NEW."closedById" IS DISTINCT FROM OLD."closedById" THEN
            RAISE EXCEPTION 'A placement closer cannot be changed once recorded.'
                USING ERRCODE = 'check_violation';
        END IF;
        IF OLD."endDate" IS NULL
           AND NEW."endDate" IS NOT NULL
           AND NEW."closedById" IS NULL THEN
            RAISE EXCEPTION 'Closing a placement requires an Admin identity.'
                USING ERRCODE = 'check_violation';
        END IF;
        validate_closer :=
            NEW."closedById" IS DISTINCT FROM OLD."closedById"
            OR (OLD."endDate" IS NULL AND NEW."endDate" IS NOT NULL);
    ELSE
        validate_closer := NEW."closedById" IS NOT NULL;
    END IF;

    IF TG_OP = 'INSERT' THEN
        SELECT "role"::TEXT, "isActive", "applicationStatus"::TEXT
        INTO actor_role, actor_is_active, actor_application_status
        FROM "User"
        WHERE "id" = NEW."createdById"
        FOR SHARE;

        IF NOT FOUND
           OR actor_role <> 'ADMIN'
           OR actor_is_active IS DISTINCT FROM true
           OR actor_application_status <> 'APPROVED' THEN
            RAISE EXCEPTION 'Placement creator must be an active, approved Admin.'
                USING ERRCODE = 'check_violation',
                    CONSTRAINT = 'StudentPlacement_createdBy_admin_check';
        END IF;
    END IF;

    IF NEW."closedById" IS NOT NULL AND validate_closer THEN
        SELECT "role"::TEXT, "isActive", "applicationStatus"::TEXT
        INTO actor_role, actor_is_active, actor_application_status
        FROM "User"
        WHERE "id" = NEW."closedById"
        FOR SHARE;

        IF NOT FOUND
           OR actor_role <> 'ADMIN'
           OR actor_is_active IS DISTINCT FROM true
           OR actor_application_status <> 'APPROVED' THEN
            RAISE EXCEPTION 'Placement closer must be an active, approved Admin.'
                USING ERRCODE = 'check_violation',
                    CONSTRAINT = 'StudentPlacement_closedBy_admin_check';
        END IF;
    END IF;

    SELECT "startDate", "endDate"
    INTO session_start, session_end
    FROM "AcademicSession"
    WHERE "id" = NEW."academicSessionId"
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'The placement academic session does not exist.'
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    -- Placement dates are DATE values. A historical endDate is exclusive,
    -- so it may equal the day after the inclusive AcademicSession endDate.
    -- A NULL endDate identifies a current placement; it only requires a
    -- valid startDate inside the session.
    IF NEW."startDate" < session_start
       OR NEW."startDate" > session_end
       OR (
           NEW."endDate" IS NOT NULL
           AND NEW."endDate" > session_end + 1
       ) THEN
        RAISE EXCEPTION 'Placement dates must fall within their academic session.'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentPlacement_validate_session_dates"
BEFORE INSERT OR UPDATE OF "academicSessionId", "startDate", "endDate",
    "createdById", "closedById"
ON "StudentPlacement"
FOR EACH ROW
EXECUTE FUNCTION "validate_student_placement_session_dates"();

CREATE FUNCTION "prevent_session_dates_invalidating_placements"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "StudentPlacement"
        WHERE "academicSessionId" = OLD."id"
          AND (
              "startDate" < NEW."startDate"
              OR "startDate" > NEW."endDate"
              OR (
                  "endDate" IS NOT NULL
                  AND "endDate" > NEW."endDate" + 1
              )
          )
    ) THEN
        RAISE EXCEPTION 'Academic session dates cannot exclude existing placements.'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "AcademicSession_preserve_placement_dates"
BEFORE UPDATE OF "startDate", "endDate"
ON "AcademicSession"
FOR EACH ROW
EXECUTE FUNCTION "prevent_session_dates_invalidating_placements"();

CREATE TYPE "StudentPlacementBaselineCandidateStatus" AS ENUM (
    'PENDING',
    'CREATED',
    'SKIPPED',
    'EXCEPTION'
);

CREATE TABLE "StudentPlacementBaselineRun" (
    "id" TEXT NOT NULL,
    "academicSessionId" TEXT NOT NULL,
    "cutoverDate" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "eligibleCount" INTEGER NOT NULL,
    "databaseFailureCount" INTEGER NOT NULL DEFAULT 0,
    "batchCount" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentPlacementBaselineRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StudentPlacementBaselineRun_academicSessionId_key"
        UNIQUE ("academicSessionId"),
    CONSTRAINT "StudentPlacementBaselineRun_academicSessionId_fkey"
        FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StudentPlacementBaselineRun_createdById_fkey"
        FOREIGN KEY ("createdById") REFERENCES "User"("id")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "StudentPlacementBaselineRun_counts_check"
        CHECK ("eligibleCount" >= 0 AND "databaseFailureCount" >= 0 AND "batchCount" >= 0)
);

CREATE INDEX "StudentPlacementBaselineRun_createdById_idx"
    ON "StudentPlacementBaselineRun"("createdById");

CREATE TABLE "StudentPlacementBaselineCandidate" (
    "baselineRunId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "StudentPlacementBaselineCandidateStatus" NOT NULL DEFAULT 'PENDING',
    "code" TEXT,
    "reason" TEXT,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "StudentPlacementBaselineCandidate_pkey"
        PRIMARY KEY ("baselineRunId", "studentId"),
    CONSTRAINT "StudentPlacementBaselineCandidate_baselineRunId_fkey"
        FOREIGN KEY ("baselineRunId") REFERENCES "StudentPlacementBaselineRun"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- Preserve missing student IDs in the snapshot so they can be reported as exceptions.
CREATE INDEX "StudentPlacementBaselineCandidate_run_status_student_idx"
    ON "StudentPlacementBaselineCandidate"("baselineRunId", "status", "studentId");

COMMIT;
