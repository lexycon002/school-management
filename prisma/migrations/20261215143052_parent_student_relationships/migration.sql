
BEGIN;

-- 1. Create parent link status enum
CREATE TYPE "public"."ParentLinkStatus"
AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- 2. Add active status to user accounts
ALTER TABLE "public"."User"
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

-- 3. Add admission number as nullable initially
ALTER TABLE "public"."Student"
ADD COLUMN "admissionNumber" TEXT;

-- 4. Generate temporary unique admission numbers for existing students
-- These can be replaced with official school admission numbers later.
UPDATE "public"."Student"
SET "admissionNumber" = 'LEGACY-' || "id"
WHERE "admissionNumber" IS NULL;

-- 5. Make admission number required
ALTER TABLE "public"."Student"
ALTER COLUMN "admissionNumber" SET NOT NULL;

-- 6. Create the many-to-many parent-student relationship table
CREATE TABLE "public"."_ParentStudent" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ParentStudent_AB_pkey"
    PRIMARY KEY ("A", "B")
);

-- 7. IMPORTANT: Copy existing parent-student relationships
-- A = Parent ID
-- B = Student ID
INSERT INTO "public"."_ParentStudent" ("A", "B")
SELECT "parentId", "id"
FROM "public"."Student";

-- 8. Create parent link request table
CREATE TABLE "public"."ParentLinkRequest" (
    "id" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "public"."ParentLinkStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,

    CONSTRAINT "ParentLinkRequest_pkey" PRIMARY KEY ("id")
);

-- 9. Create indexes
CREATE UNIQUE INDEX "Student_admissionNumber_key"
ON "public"."Student"("admissionNumber");

CREATE UNIQUE INDEX "ParentLinkRequest_parentId_studentId_key"
ON "public"."ParentLinkRequest"("parentId", "studentId");

CREATE INDEX "ParentLinkRequest_status_idx"
ON "public"."ParentLinkRequest"("status");

CREATE INDEX "_ParentStudent_B_index"
ON "public"."_ParentStudent"("B");

-- 10. Remove old parent relationship constraint and column
ALTER TABLE "public"."Student"
DROP CONSTRAINT "Student_parentId_fkey";

ALTER TABLE "public"."Student"
DROP COLUMN "parentId";

-- 11. Add foreign keys for parent link requests
ALTER TABLE "public"."ParentLinkRequest"
ADD CONSTRAINT "ParentLinkRequest_parentId_fkey"
FOREIGN KEY ("parentId")
REFERENCES "public"."Parent"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."ParentLinkRequest"
ADD CONSTRAINT "ParentLinkRequest_studentId_fkey"
FOREIGN KEY ("studentId")
REFERENCES "public"."Student"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."ParentLinkRequest"
ADD CONSTRAINT "ParentLinkRequest_reviewedById_fkey"
FOREIGN KEY ("reviewedById")
REFERENCES "public"."User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- 12. Add foreign keys for parent-student relationships
ALTER TABLE "public"."_ParentStudent"
ADD CONSTRAINT "_ParentStudent_A_fkey"
FOREIGN KEY ("A")
REFERENCES "public"."Parent"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."_ParentStudent"
ADD CONSTRAINT "_ParentStudent_B_fkey"
FOREIGN KEY ("B")
REFERENCES "public"."Student"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
