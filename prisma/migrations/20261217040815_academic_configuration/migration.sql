-- Create academic sessions and terms without changing existing academic records.
CREATE TYPE "AcademicTermName" AS ENUM ('FIRST_TERM', 'SECOND_TERM', 'THIRD_TERM');

CREATE TABLE "AcademicSession" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademicSession_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AcademicSession_date_range_check" CHECK ("endDate" >= "startDate")
);

CREATE TABLE "AcademicTerm" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "name" "AcademicTermName" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademicTerm_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AcademicTerm_date_range_check" CHECK ("endDate" >= "startDate")
);

CREATE UNIQUE INDEX "AcademicSession_name_key" ON "AcademicSession"("name");

CREATE UNIQUE INDEX "AcademicSession_single_active_key"
    ON "AcademicSession"("isActive")
    WHERE "isActive" = true;

CREATE UNIQUE INDEX "AcademicTerm_sessionId_name_key" ON "AcademicTerm"("sessionId", "name");

CREATE UNIQUE INDEX "AcademicTerm_single_active_per_session_key"
    ON "AcademicTerm"("sessionId")
    WHERE "isActive" = true;

ALTER TABLE "Grade"
    ADD COLUMN "displayName" TEXT NOT NULL DEFAULT '',
    ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

UPDATE "Grade"
SET "displayName" = CASE "level"
    WHEN 1 THEN 'JSS 1'
    WHEN 2 THEN 'JSS 2'
    WHEN 3 THEN 'JSS 3'
    WHEN 4 THEN 'SS 1'
    WHEN 5 THEN 'SS 2'
    WHEN 6 THEN 'SS 3'
    ELSE 'Grade ' || "level"::TEXT
END
WHERE "displayName" !~ '[^[:space:]]';

CREATE FUNCTION "set_grade_display_name"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF (TG_OP = 'UPDATE' AND NEW."level" IS DISTINCT FROM OLD."level")
       OR NEW."displayName" IS NULL
       OR NEW."displayName" !~ '[^[:space:]]' THEN
        NEW."displayName" := CASE NEW."level"
            WHEN 1 THEN 'JSS 1'
            WHEN 2 THEN 'JSS 2'
            WHEN 3 THEN 'JSS 3'
            WHEN 4 THEN 'SS 1'
            WHEN 5 THEN 'SS 2'
            WHEN 6 THEN 'SS 3'
            ELSE 'Grade ' || NEW."level"::TEXT
        END;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "Grade_set_display_name"
BEFORE INSERT OR UPDATE OF "level", "displayName" ON "Grade"
FOR EACH ROW
EXECUTE FUNCTION "set_grade_display_name"();

ALTER TABLE "Grade"
    ADD CONSTRAINT "Grade_displayName_non_empty_check"
    CHECK ("displayName" ~ '[^[:space:]]');

ALTER TABLE "Class"
    ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "AcademicTerm"
    ADD CONSTRAINT "AcademicTerm_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "require_active_session_for_active_term"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    session_is_active BOOLEAN;
BEGIN
    IF NEW."isActive" THEN
        SELECT "isActive"
        INTO session_is_active
        FROM "AcademicSession"
        WHERE "id" = NEW."sessionId"
        FOR UPDATE;

        IF NOT COALESCE(session_is_active, false) THEN
            RAISE EXCEPTION 'An active term must belong to an active academic session.'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "AcademicTerm_require_active_session"
BEFORE INSERT OR UPDATE OF "isActive", "sessionId" ON "AcademicTerm"
FOR EACH ROW
EXECUTE FUNCTION "require_active_session_for_active_term"();

CREATE FUNCTION "prevent_session_deactivation_with_active_terms"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD."isActive" AND NOT NEW."isActive"
       AND EXISTS (
           SELECT 1
           FROM "AcademicTerm"
           WHERE "sessionId" = OLD."id"
             AND "isActive"
       ) THEN
        RAISE EXCEPTION 'Deactivate active academic terms before deactivating the session.'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "AcademicSession_prevent_deactivation_with_active_terms"
BEFORE UPDATE OF "isActive" ON "AcademicSession"
FOR EACH ROW
EXECUTE FUNCTION "prevent_session_deactivation_with_active_terms"();
