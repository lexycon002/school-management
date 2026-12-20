BEGIN;

CREATE TYPE "ActivityCategory" AS ENUM (
    'AUTHENTICATION',
    'USER_MANAGEMENT',
    'ADMISSIONS',
    'STUDENTS',
    'TEACHERS',
    'ACADEMIC',
    'ATTENDANCE',
    'RESULTS',
    'ASSIGNMENTS',
    'TIMETABLE',
    'ANNOUNCEMENTS',
    'PARENT_COMMUNICATION',
    'SYSTEM'
);

CREATE TYPE "ActivityOutcome" AS ENUM ('SUCCESS', 'FAILURE');

CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" "UserRole" NOT NULL,
    "action" TEXT NOT NULL,
    "category" "ActivityCategory" NOT NULL,
    "outcome" "ActivityOutcome" NOT NULL DEFAULT 'SUCCESS',
    "description" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ActivityLog_actorId_fkey"
        FOREIGN KEY ("actorId") REFERENCES "User"("id")
        ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ActivityLog_createdAt_idx"
    ON "ActivityLog"("createdAt");
CREATE INDEX "ActivityLog_category_createdAt_idx"
    ON "ActivityLog"("category", "createdAt");
CREATE INDEX "ActivityLog_actorId_createdAt_idx"
    ON "ActivityLog"("actorId", "createdAt");
CREATE INDEX "ActivityLog_actorRole_createdAt_idx"
    ON "ActivityLog"("actorRole", "createdAt");
CREATE INDEX "ActivityLog_entityType_entityId_createdAt_idx"
    ON "ActivityLog"("entityType", "entityId", "createdAt");

COMMIT;
