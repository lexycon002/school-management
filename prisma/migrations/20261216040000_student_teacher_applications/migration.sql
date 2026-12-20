BEGIN;

CREATE TYPE "public"."ApplicationStatus" AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
);

ALTER TABLE "public"."User"
    ADD COLUMN "phone" TEXT,
    ADD COLUMN "applicationStatus" "public"."ApplicationStatus" NOT NULL DEFAULT 'APPROVED',
    ADD COLUMN "reviewedAt" TIMESTAMP(3),
    ADD COLUMN "reviewedById" TEXT,
    ADD COLUMN "reviewNote" TEXT;

ALTER TABLE "public"."Student"
    ADD COLUMN "otherName" TEXT,
    ALTER COLUMN "bloodType" DROP NOT NULL;

ALTER TABLE "public"."Teacher"
    ALTER COLUMN "surname" DROP NOT NULL,
    ALTER COLUMN "address" DROP NOT NULL,
    ALTER COLUMN "bloodType" DROP NOT NULL,
    ALTER COLUMN "sex" DROP NOT NULL,
    ALTER COLUMN "birthday" DROP NOT NULL;

CREATE SEQUENCE "public"."StudentAdmissionNumber_seq"
    AS BIGINT
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    NO CYCLE;

SELECT setval(
    '"public"."StudentAdmissionNumber_seq"',
    COALESCE(
        MAX(SUBSTRING("admissionNumber" FROM '^STU-[0-9]{4}-([0-9]+)$')::BIGINT),
        0
    ) + 1,
    false
)
FROM "public"."Student";

CREATE UNIQUE INDEX "User_email_lower_key"
    ON "public"."User" (LOWER("email"))
    WHERE "email" IS NOT NULL;

CREATE INDEX "User_role_applicationStatus_createdAt_idx"
    ON "public"."User"("role", "applicationStatus", "createdAt");

ALTER TABLE "public"."User"
    ADD CONSTRAINT "User_reviewedById_fkey"
    FOREIGN KEY ("reviewedById") REFERENCES "public"."User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
