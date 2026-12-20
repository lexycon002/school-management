import { describe, expect, it } from "vitest";
import {
  assessBaselineAssignmentSnapshot,
  assessBaselineEligibility,
  baselineOperationKey,
  baselineSnapshotOperationKey,
  baselineRunStatusAfterPreparation,
  baselineCompletionPercent,
  decideBaselineSnapshotPreparation,
  decideBaselineCandidate,
  decideBaselineRunClaim,
  getBaselinePreviewState,
  hasNoEligibleBaselineCandidates,
  hasExactlyOneActiveSession,
  isBaselineRunActive,
  isDateWithinSession,
  type BaselineEligibilityInput,
} from "./studentPlacementBaselineRules";

const eligibleStudent: BaselineEligibilityInput = {
  studentExists: true,
  role: "STUDENT",
  applicationStatus: "APPROVED",
  classAssigned: true,
  classExists: true,
  gradeExists: true,
  classGradeMatches: true,
  classIsActive: true,
  gradeIsActive: true,
};

describe("baseline candidate rules", () => {
  it("detects class and grade changes after a bulk snapshot", () => {
    const snapshot = {
      method: "ALL" as const,
      scopeId: null,
      sourceClassId: 7,
      sourceGradeId: 3,
      targetClassId: 7,
      targetGradeId: 3,
      currentClassId: 7,
      currentGradeId: 3,
    };

    expect(
      assessBaselineAssignmentSnapshot({
        ...snapshot,
        currentClassId: 8,
      })
    ).toMatchObject({
      valid: false,
      code: "STUDENT_ASSIGNMENT_CHANGED",
    });
    expect(
      assessBaselineAssignmentSnapshot({
        ...snapshot,
        currentGradeId: 4,
      })
    ).toMatchObject({
      valid: false,
      code: "STUDENT_ASSIGNMENT_CHANGED",
    });
  });

  it("detects when a candidate no longer belongs to its class or grade scope", () => {
    const snapshot = {
      sourceClassId: 7,
      sourceGradeId: 3,
      targetClassId: 7,
      targetGradeId: 3,
      currentClassId: 7,
      currentGradeId: 3,
    };

    expect(
      assessBaselineAssignmentSnapshot({
        ...snapshot,
        method: "CLASS",
        scopeId: "7",
        currentClassId: 8,
      })
    ).toMatchObject({ valid: false, code: "BASELINE_SCOPE_CHANGED" });
    expect(
      assessBaselineAssignmentSnapshot({
        ...snapshot,
        method: "GRADE",
        scopeId: "3",
        currentGradeId: 4,
      })
    ).toMatchObject({ valid: false, code: "BASELINE_SCOPE_CHANGED" });
  });

  it("allows an explicitly selected individual target but rejects assignment drift", () => {
    const individualSnapshot = {
      method: "INDIVIDUAL" as const,
      scopeId: "student-1",
      sourceClassId: 7,
      sourceGradeId: 3,
      targetClassId: 9,
      targetGradeId: 4,
      currentClassId: 7,
      currentGradeId: 3,
    };

    expect(assessBaselineAssignmentSnapshot(individualSnapshot).valid).toBe(true);
    expect(
      assessBaselineAssignmentSnapshot({
        ...individualSnapshot,
        currentClassId: 8,
      })
    ).toMatchObject({ valid: false, code: "STUDENT_ASSIGNMENT_CHANGED" });
  });

  it("allows an unassigned candidate to be revalidated only after a valid class assignment", () => {
    const gradeSnapshot = {
      method: "GRADE" as const,
      scopeId: "3",
      sourceClassId: null,
      sourceGradeId: 3,
      targetClassId: null,
      targetGradeId: null,
      currentClassId: 8,
      currentGradeId: 3,
    };
    expect(assessBaselineAssignmentSnapshot(gradeSnapshot).valid).toBe(true);

    expect(
      assessBaselineAssignmentSnapshot({
        ...gradeSnapshot,
        currentGradeId: 4,
      })
    ).toMatchObject({ valid: false, code: "BASELINE_SCOPE_CHANGED" });

    expect(
      assessBaselineAssignmentSnapshot({
        ...gradeSnapshot,
        method: "INDIVIDUAL",
        scopeId: "student-1",
        targetClassId: 8,
        targetGradeId: 3,
      }).valid
    ).toBe(true);
    expect(
      assessBaselineAssignmentSnapshot({
        ...gradeSnapshot,
        method: "INDIVIDUAL",
        scopeId: "student-1",
        targetClassId: 9,
        targetGradeId: 3,
      })
    ).toMatchObject({ valid: false, code: "STUDENT_ASSIGNMENT_CHANGED" });
  });

  it("completes prepared runs with only skipped candidates", () => {
    const onlySkipped = ["SKIPPED"] as const;
    expect(baselineRunStatusAfterPreparation(onlySkipped)).toBe("COMPLETED");
  });

  it("completes prepared runs with only exception candidates", () => {
    const onlyExceptions = ["EXCEPTION"] as const;
    expect(baselineRunStatusAfterPreparation(onlyExceptions)).toBe("COMPLETED");
  });

  it("creates distinct fresh snapshot keys without replacing the historical operation key", () => {
    const identity = {
      sessionId: "session-1",
      cutoverDate: "2026-09-01",
      method: "ALL" as const,
      scopeId: null,
    };
    const originalKey = baselineOperationKey(identity);
    const freshKey = baselineSnapshotOperationKey(originalKey, "request-2");

    expect(freshKey).not.toBe(originalKey);
    expect(baselineSnapshotOperationKey(originalKey, "request-2")).toBe(
      freshKey
    );
    expect(baselineSnapshotOperationKey(originalKey, "request-3")).not.toBe(
      freshKey
    );
  });

  it("reuses idempotent requests, permits a new snapshot when no run is active, and blocks concurrent fresh requests", () => {
    expect(
      decideBaselineSnapshotPreparation({
        freshRequested: true,
        requestedRunExists: true,
        activeRunExists: true,
      })
    ).toBe("REUSE_REQUESTED_RUN");
    expect(
      decideBaselineSnapshotPreparation({
        freshRequested: true,
        requestedRunExists: false,
        activeRunExists: false,
      })
    ).toBe("CREATE_SNAPSHOT");
    expect(
      decideBaselineSnapshotPreparation({
        freshRequested: true,
        requestedRunExists: false,
        activeRunExists: true,
      })
    ).toBe("BLOCK_ACTIVE_RUN");
    expect(
      decideBaselineSnapshotPreparation({
        freshRequested: false,
        requestedRunExists: false,
        activeRunExists: true,
      })
    ).toBe("REUSE_ACTIVE_RUN");
    expect(isBaselineRunActive("PREPARED")).toBe(true);
    expect(isBaselineRunActive("RUNNING")).toBe(true);
    expect(isBaselineRunActive("FAILED")).toBe(true);
    expect(isBaselineRunActive("COMPLETED")).toBe(false);
  });

  it("distinguishes empty, pending, completed-with-placements, exceptions and skipped snapshots", () => {
    const defaults = {
      pending: 0,
      created: 0,
      skipped: 0,
      exceptions: 0,
      status: "COMPLETED" as const,
    };

    expect(getBaselinePreviewState({ ...defaults, total: 0 })).toBe(
      "NO_CANDIDATES"
    );
    expect(
      getBaselinePreviewState({
        ...defaults,
        total: 2,
        pending: 2,
        status: "PREPARED",
      })
    ).toBe("AWAITING_PROCESSING");
    expect(
      getBaselinePreviewState({
        ...defaults,
        total: 2,
        created: 1,
        exceptions: 1,
      })
    ).toBe("COMPLETED_WITH_PLACEMENTS");
    expect(
      getBaselinePreviewState({
        ...defaults,
        total: 2,
        exceptions: 2,
      })
    ).toBe("COMPLETED_WITH_EXCEPTIONS");
    expect(
      getBaselinePreviewState({
        ...defaults,
        total: 2,
        skipped: 2,
      })
    ).toBe("COMPLETED_WITH_SKIPS");
    expect(baselineCompletionPercent({ ...defaults, total: 0 })).toBe(0);
    expect(
      hasNoEligibleBaselineCandidates({
        total: 2,
        pending: 0,
        created: 0,
      })
    ).toBe(true);
    expect(
      hasNoEligibleBaselineCandidates({
        total: 0,
        pending: 0,
        created: 0,
      })
    ).toBe(false);
  });

  it("keeps runs with pending candidates executable and resumable", () => {
    expect(baselineRunStatusAfterPreparation(["PENDING", "SKIPPED"])).toBe(
      "PREPARED"
    );
    expect(
      decideBaselineRunClaim({
        status: "PREPARED",
        leaseUntil: null,
        storedToken: null,
        suppliedToken: null,
        now: new Date("2026-09-01T00:00:00Z"),
      })
    ).toBe("CLAIM");
    expect(
      decideBaselineRunClaim({
        status: "FAILED",
        leaseUntil: null,
        storedToken: null,
        suppliedToken: null,
        now: new Date("2026-09-01T00:00:00Z"),
      })
    ).toBe("CLAIM");
  });

  it("requires exactly one active session and a cutover within its inclusive range", () => {
    expect(hasExactlyOneActiveSession(0)).toBe(false);
    expect(hasExactlyOneActiveSession(1)).toBe(true);
    expect(hasExactlyOneActiveSession(2)).toBe(false);
    expect(isDateWithinSession("2026-09-01", "2026-09-01", "2027-06-30")).toBe(true);
    expect(isDateWithinSession("2027-07-01", "2026-09-01", "2027-06-30")).toBe(false);
    expect(isDateWithinSession("2026-01-01", "2026-09-01", "2027-06-30")).toBe(false);
  });

  it("allows only approved Student accounts with valid active assignments", () => {
    expect(assessBaselineEligibility(eligibleStudent)).toEqual({
      eligible: true,
      code: null,
      reason: null,
    });
    expect(
      assessBaselineEligibility({
        ...eligibleStudent,
        role: "PARENT",
      }).code
    ).toBe("STUDENT_NOT_APPROVED");
    expect(
      assessBaselineEligibility({
        ...eligibleStudent,
        applicationStatus: "PENDING",
      }).eligible
    ).toBe(false);
  });

  it("keeps missing students reportable as exceptions", () => {
    expect(
      assessBaselineEligibility({
        ...eligibleStudent,
        studentExists: false,
      })
    ).toMatchObject({
      eligible: false,
      code: "STUDENT_NOT_FOUND",
    });
  });

  it("reports invalid or inactive assignments without allowing placement creation", () => {
    expect(
      assessBaselineEligibility({
        ...eligibleStudent,
        classAssigned: false,
        classExists: false,
      })
    ).toMatchObject({
      eligible: false,
      code: "CLASS_NOT_ASSIGNED",
    });
    expect(
      assessBaselineEligibility({
        ...eligibleStudent,
        classGradeMatches: false,
      }).code
    ).toBe("CLASS_GRADE_MISMATCH");
    expect(
      assessBaselineEligibility({
        ...eligibleStudent,
        classIsActive: false,
      }).code
    ).toBe("CLASS_INACTIVE");
    expect(
      assessBaselineEligibility({
        ...eligibleStudent,
        gradeIsActive: false,
      }).code
    ).toBe("GRADE_INACTIVE");
  });

  it("preserves current placements rather than overwriting them", () => {
    expect(
      decideBaselineCandidate(
        { eligible: true, code: null, reason: null },
        true,
        null,
        "2026-09-01"
      )
    ).toMatchObject({ status: "SKIPPED", code: "CURRENT_PLACEMENT_EXISTS" });
  });

  it("skips an existing baseline for the same date and rejects a different date", () => {
    expect(
      decideBaselineCandidate(
        { eligible: true, code: null, reason: null },
        false,
        "2026-09-01",
        "2026-09-01"
      ).status
    ).toBe("SKIPPED");
    expect(
      decideBaselineCandidate(
        { eligible: true, code: null, reason: null },
        false,
        "2026-09-01",
        "2026-09-02"
      )
    ).toMatchObject({ status: "EXCEPTION", code: "BASELINE_CUTOVER_MISMATCH" });
  });

  it("never creates a placement for an exception candidate", () => {
    expect(
      decideBaselineCandidate(
        {
          eligible: false,
          code: "CLASS_INACTIVE",
          reason: "Class inactive",
        },
        false,
        null,
        "2026-09-01"
      )
    ).toMatchObject({ status: "EXCEPTION", code: "CLASS_INACTIVE" });
  });

  it("blocks a second execution while a lease is active", () => {
    expect(
      decideBaselineRunClaim({
        status: "RUNNING",
        leaseUntil: new Date("2026-09-01T00:02:00Z"),
        storedToken: "execution-token",
        suppliedToken: null,
        now: new Date("2026-09-01T00:01:00Z"),
      })
    ).toBe("ALREADY_RUNNING");
  });

  it("allows safe lease reclamation after expiry and rejects stale tokens", () => {
    const now = new Date("2026-09-01T00:03:00Z");
    expect(
      decideBaselineRunClaim({
        status: "RUNNING",
        leaseUntil: new Date("2026-09-01T00:02:00Z"),
        storedToken: "old-token",
        suppliedToken: null,
        now,
      })
    ).toBe("CLAIM");
    expect(
      decideBaselineRunClaim({
        status: "RUNNING",
        leaseUntil: new Date("2026-09-01T00:02:00Z"),
        storedToken: "old-token",
        suppliedToken: "stale-token",
        now,
      })
    ).toBe("INVALID_TOKEN");
    expect(
      decideBaselineRunClaim({
        status: "FAILED",
        leaseUntil: null,
        storedToken: null,
        suppliedToken: null,
        now,
      })
    ).toBe("CLAIM");
  });

  it("does not report a run complete while candidates remain", () => {
    expect(
      baselineCompletionPercent({
        total: 10,
        created: 8,
        skipped: 1,
        pending: 1,
        status: "RUNNING",
      })
    ).toBe(90);
    expect(
      baselineCompletionPercent({
        total: 10,
        created: 8,
        skipped: 2,
        pending: 0,
        status: "COMPLETED",
      })
    ).toBe(100);
    expect(
      baselineCompletionPercent({
        total: 10,
        created: 10,
        skipped: 0,
        pending: 0,
        status: "FAILED",
      })
    ).toBe(99);
  });
});
