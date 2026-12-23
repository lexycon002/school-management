# Rollback procedure

The migration creates a reversible backup table:

- `ApplicationIdentifierMigrationBackup.studentId`
- `originalAdmissionNumber`
- `originalApplicationStatus`
- `preservedAt`
- `migrationName`

Backup rows use `ON CONFLICT (studentId) DO NOTHING`, so reruns and partial migrations never overwrite existing preservation data.

## Before applying

1. Take and verify a database snapshot.
2. Run the disposable migration validation script against a disposable PostgreSQL database.
3. Confirm no migration preflight exception is returned.

Both `migration.sql` and `rollback.sql` run inside explicit PostgreSQL transactions.
Any SQL error aborts the complete migration or rollback.

## Rollback after application

1. Stop application writes and new admissions.
2. Confirm no pending/rejected record backed up by this migration has changed status.
   Rollback restores only a record whose current `applicationStatus` still equals
   `originalApplicationStatus` and is still `PENDING` or `REJECTED`.
3. Confirm no backed-up record has a non-null `admissionNumber` that was assigned
   after migration. The rollback preserves such records and refuses to overwrite it.
4. Run `rollback.sql` against the migrated database.
5. Verify:
   - pending/rejected students have their original admission numbers restored;
   - approved FGCI numbers remain unchanged;
   - approved STU numbers remain unchanged;
   - no Student row has a null `admissionNumber`;
   - the application/build uses the previous schema.
6. Keep `ApplicationIdentifierMigrationBackup` until verification is complete.
7. Only after verification, optionally drop it with:

   ```sql
   DROP TABLE "public"."ApplicationIdentifierMigrationBackup";
   ```

Do not remove the backup table during an in-progress or unverified rollback.

The backup table contains a `restoredAt` marker. Once it is set for a migrated
record, the rollback script refuses a second rollback, preventing stale or repeated
restoration. Records that have subsequently been approved or otherwise changed are
intentionally preserved and are not overwritten.

The rollback script also creates
`ApplicationIdentifierMigrationRollbackMarker`. This migration-level marker remains
after rollback, so even a rollback that restored no rows cannot be repeated. It is
separate from the identifier backup and must not be dropped before rollback
verification.

When a successfully rolled-back database is migrated again, the forward migration
clears stale rollback-marker and per-record restoration-marker values so the new
migration cycle can be rolled back normally.

Running the forward migration a second time is intended to reconcile completed
migration work. Existing backup rows are preserved with `ON CONFLICT DO NOTHING`.
Existing STU application references are retained or explicitly rejected when they
conflict with the identifier being migrated. A partial schema with only one of
`applicationReference` or `enrollmentYear` is rejected rather than silently
completed.
