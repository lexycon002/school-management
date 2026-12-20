CREATE TYPE "EmailNotificationStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'ACCEPTED',
    'FAILED',
    'CANCELLED'
);

CREATE TYPE "EmailNotificationType" AS ENUM (
    'STUDENT_APPLICATION_RECEIVED',
    'STUDENT_APPLICATION_ADMIN',
    'STUDENT_APPLICATION_APPROVED',
    'STUDENT_APPLICATION_REJECTED',
    'TEACHER_APPLICATION_RECEIVED',
    'PARENT_REGISTRATION_OTP',
    'PARENT_REGISTRATION_APPROVED',
    'PARENT_REGISTRATION_REJECTED',
    'PARENT_STUDENT_LINKED'
);

CREATE TABLE "EmailNotification" (
    "id" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "recipientName" TEXT,
    "notificationType" "EmailNotificationType" NOT NULL,
    "subject" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "EmailNotificationStatus" NOT NULL DEFAULT 'PENDING',
    "providerMessageId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "relatedEntityId" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextRetryAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "lastAttemptedAt" TIMESTAMP(3),
    "processingLeaseUntil" TIMESTAMP(3),
    "leaseToken" TEXT,
    "isRetryable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailNotification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmailNotification_idempotencyKey_key"
    ON "EmailNotification"("idempotencyKey");
CREATE INDEX "EmailNotification_status_nextRetryAt_createdAt_idx"
    ON "EmailNotification"("status", "nextRetryAt", "createdAt");
CREATE INDEX "EmailNotification_recipientEmail_createdAt_idx"
    ON "EmailNotification"("recipientEmail", "createdAt");
CREATE INDEX "EmailNotification_notificationType_createdAt_idx"
    ON "EmailNotification"("notificationType", "createdAt");
CREATE INDEX "EmailNotification_relatedEntityId_notificationType_idx"
    ON "EmailNotification"("relatedEntityId", "notificationType");
