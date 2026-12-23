import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migrationDirectory = path.resolve(
  process.cwd(),
  "prisma/migrations/20261221000000_separate_application_and_admission_numbers"
);
const migrationSql = fs.readFileSync(
  path.join(migrationDirectory, "migration.sql"),
  "utf8"
);
const rollbackSql = fs.readFileSync(
  path.join(migrationDirectory, "rollback.sql"),
  "utf8"
);
const validationSql = fs.readFileSync(
  path.join(migrationDirectory, "validate-migration.sql"),
  "utf8"
);

describe("application identifier migration safeguards", () => {
  it("backs up pending and rejected identifiers without overwriting existing rows", () => {
    expect(migrationSql).toContain(
      'CREATE TABLE IF NOT EXISTS "public"."ApplicationIdentifierMigrationBackup"'
    );
    expect(migrationSql).toContain("ON CONFLICT (\"studentId\") DO NOTHING");
    expect(migrationSql).toContain('"originalApplicationStatus"');
    expect(migrationSql).toContain('"preservedAt"');
    expect(migrationSql).toContain('"restoredAt"');
    expect(migrationSql).toContain("BEGIN;");
    expect(migrationSql).toContain("COMMIT;");
  });

  it("uses status-aware repeated-rollbacks and does not clear every approved enrollment year", () => {
    expect(rollbackSql).toContain(
      'applicant."applicationStatus"::TEXT = backup."originalApplicationStatus"'
    );
    expect(rollbackSql).toContain(
      'AND applicant."applicationStatus" IN (\'PENDING\', \'REJECTED\')'
    );
    expect(rollbackSql).toContain(
      'this migration has already been rolled back'
    );
    expect(rollbackSql).toContain(
      "ApplicationIdentifierMigrationRollbackMarker"
    );
    expect(rollbackSql).not.toContain(
      'SET "enrollmentYear" = NULL\nFROM "public"."User"'
    );
  });

  it("backfills approved FGCI years and preserves approved legacy STU identifiers", () => {
    expect(migrationSql).toContain(
      'SET "enrollmentYear" ='
    );
    expect(migrationSql).toContain(
      'AND applicant."applicationStatus" = \'APPROVED\''
    );
    expect(migrationSql).toContain(
      'SET "applicationReference" = student."admissionNumber"'
    );
  });

  it("contains preflight checks for malformed, duplicate and oversized identifiers", () => {
    expect(migrationSql).toContain("malformed FGCI admission identifier");
    expect(migrationSql).toContain("invalid year or numeric sequence component");
    expect(migrationSql).toContain("malformed STU admission identifier");
    expect(migrationSql).toContain("STU sequence value exceeds supported integer range");
    expect(migrationSql).toContain("duplicate final admission numbers");
    expect(migrationSql).toContain("duplicate application references");
    expect(migrationSql).toContain(
      "maximum safe FGCI sequence is 2147483645"
    );
    expect(migrationSql).toContain(
      "existing applicationReference conflicts with an existing STU identifier"
    );
  });

  it("documents and implements reversible identifier restoration", () => {
    expect(rollbackSql).toContain(
      '"admissionNumber" = backup."originalAdmissionNumber"'
    );
    expect(rollbackSql).toContain("DROP TABLE");
    expect(
      fs.readFileSync(path.join(migrationDirectory, "ROLLBACK.md"), "utf8")
    ).toContain("Keep `ApplicationIdentifierMigrationBackup` until verification");
  });

  it("has disposable validation fixtures for pending, rejected and approved cases", () => {
    expect(validationSql).toContain("LEGACY-ORIGINAL-001");
    expect(validationSql).toContain("'REJECTED'");
    expect(validationSql).toContain("FGCI/2026/0007");
    expect(validationSql).toContain("STU-2025-000009");
    expect(validationSql).toContain("Counter");
  });

  it("provides disposable rerun, overflow, and post-migration status-change fixtures", () => {
    const overflow = fs.readFileSync(
      path.join(migrationDirectory, "validate-overflow-identifiers.sql"),
      "utf8"
    );
    const rerun = fs.readFileSync(
      path.join(migrationDirectory, "validate-rerun-migration.sql"),
      "utf8"
    );
    const pendingApproved = fs.readFileSync(
      path.join(migrationDirectory, "validate-pending-approved-rollback.sql"),
      "utf8"
    );
    const rejectedChanged = fs.readFileSync(
      path.join(migrationDirectory, "validate-rejected-changed-rollback.sql"),
      "utf8"
    );

    expect(overflow).toContain("FGCI/2026/2147483646");
    expect(rerun.match(/\\ir migration\.sql/g)).toHaveLength(2);
    expect(pendingApproved).toContain("SET \"applicationStatus\" = 'APPROVED'");
    expect(pendingApproved).toContain("FGCI/2026/0001");
    expect(rejectedChanged).toContain("SET \"applicationStatus\" = 'PENDING'");
    expect(rejectedChanged).toContain("restoredAt");

    for (const fileName of [
      "validate-overflow-2147483645.sql",
      "validate-overflow-identifiers.sql",
      "validate-overflow-2147483647.sql",
    ]) {
      expect(fs.existsSync(path.join(migrationDirectory, fileName))).toBe(true);
    }
  });

  it("provides disposable malformed and duplicate identifier preflight fixtures", () => {
    const malformed = fs.readFileSync(
      path.join(migrationDirectory, "validate-malformed-identifiers.sql"),
      "utf8"
    );
    const duplicate = fs.readFileSync(
      path.join(migrationDirectory, "validate-duplicate-identifiers.sql"),
      "utf8"
    );
    const wrapper = fs.readFileSync(
      path.join(migrationDirectory, "validate-migration.ps1"),
      "utf8"
    );

    expect(malformed).toContain("FGCI/2026/not-a-number");
    expect(duplicate).toContain("STU-2026-000031");
    expect(wrapper).toContain("localhost");
    expect(wrapper).toContain("127.0.0.1");
  });
});
