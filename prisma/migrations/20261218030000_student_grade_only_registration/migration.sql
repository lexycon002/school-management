-- Students may have a required grade before an Admin allocates a class arm.
-- The existing composite class/grade foreign key remains in place and applies
-- whenever classId is non-null.
ALTER TABLE "public"."Student"
    ALTER COLUMN "classId" DROP NOT NULL;
