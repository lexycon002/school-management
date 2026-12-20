BEGIN;

CREATE TYPE "public"."ParentRegistrationStatus" AS ENUM (
    'PENDING_OTP',
    'PENDING_REVIEW',
    'APPROVED',
    'REJECTED',
    'EXPIRED'
);

CREATE TYPE "public"."TrustedGuardianContactType" AS ENUM ('EMAIL', 'PHONE');

CREATE TABLE "public"."TrustedGuardianContact" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "public"."TrustedGuardianContactType" NOT NULL,
    "value" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrustedGuardianContact_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."ParentRegistrationRequest" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "bloodType" TEXT NOT NULL,
    "passwordHash" TEXT,
    "status" "public"."ParentRegistrationStatus" NOT NULL DEFAULT 'PENDING_OTP',
    "trustedContactId" TEXT,
    "otpHash" TEXT,
    "otpExpiresAt" TIMESTAMP(3),
    "otpSentAt" TIMESTAMP(3),
    "otpAttempts" INTEGER NOT NULL DEFAULT 0,
    "verifiedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "approvedAt" TIMESTAMP(3),
    "parentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParentRegistrationRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."ParentRegistrationRateLimit" (
    "key" TEXT NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hits" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ParentRegistrationRateLimit_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "TrustedGuardianContact_studentId_type_value_key"
ON "public"."TrustedGuardianContact"("studentId", "type", "value");

CREATE INDEX "TrustedGuardianContact_type_value_idx"
ON "public"."TrustedGuardianContact"("type", "value");

CREATE INDEX "TrustedGuardianContact_studentId_idx"
ON "public"."TrustedGuardianContact"("studentId");

CREATE INDEX "ParentRegistrationRequest_status_createdAt_idx"
ON "public"."ParentRegistrationRequest"("status", "createdAt");

CREATE INDEX "ParentRegistrationRequest_studentId_email_idx"
ON "public"."ParentRegistrationRequest"("studentId", "email");

CREATE INDEX "ParentRegistrationRequest_email_createdAt_idx"
ON "public"."ParentRegistrationRequest"("email", "createdAt");

CREATE UNIQUE INDEX "ParentRegistrationRequest_active_student_email_key"
ON "public"."ParentRegistrationRequest"("studentId", "email")
WHERE "status" IN ('PENDING_OTP', 'PENDING_REVIEW');

CREATE INDEX "ParentRegistrationRateLimit_windowStartedAt_idx"
ON "public"."ParentRegistrationRateLimit"("windowStartedAt");

ALTER TABLE "public"."TrustedGuardianContact"
ADD CONSTRAINT "TrustedGuardianContact_studentId_fkey"
FOREIGN KEY ("studentId") REFERENCES "public"."Student"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."TrustedGuardianContact"
ADD CONSTRAINT "TrustedGuardianContact_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "public"."User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."ParentRegistrationRequest"
ADD CONSTRAINT "ParentRegistrationRequest_studentId_fkey"
FOREIGN KEY ("studentId") REFERENCES "public"."Student"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."ParentRegistrationRequest"
ADD CONSTRAINT "ParentRegistrationRequest_trustedContactId_fkey"
FOREIGN KEY ("trustedContactId") REFERENCES "public"."TrustedGuardianContact"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "public"."ParentRegistrationRequest"
ADD CONSTRAINT "ParentRegistrationRequest_reviewedById_fkey"
FOREIGN KEY ("reviewedById") REFERENCES "public"."User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "public"."ParentRegistrationRequest"
ADD CONSTRAINT "ParentRegistrationRequest_parentId_fkey"
FOREIGN KEY ("parentId") REFERENCES "public"."Parent"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
