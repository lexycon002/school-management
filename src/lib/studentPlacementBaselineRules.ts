export type BaselineEligibilityInput = {
  studentExists: boolean;
  role: string | null;
  applicationStatus: string | null;
  classAssigned: boolean;
  classExists: boolean;
  gradeExists: boolean;
  classGradeMatches: boolean;
  classIsActive: boolean;
  gradeIsActive: boolean;
};

export type BaselineEligibility = {
  eligible: boolean;
  code: string | null;
  reason: string | null;
};

export function hasExactlyOneActiveSession(activeSessionCount: number): boolean {
  return activeSessionCount === 1;
}

export function isDateWithinSession(
  date: string,
  sessionStartDate: string,
  sessionEndDate: string
): boolean {
  return (
    date >= sessionStartDate &&
    date <= sessionEndDate &&
    sessionStartDate <= sessionEndDate
  );
}

export type BaselineAssignmentSnapshotInput = {
  method: "INDIVIDUAL" | "CLASS" | "GRADE" | "ALL";
  scopeId: string | null;
  sourceClassId: number | null;
  sourceGradeId: number | null;
  targetClassId: number | null;
  targetGradeId: number | null;
  currentClassId: number;
  currentGradeId: number;
};

export type BaselineAssignmentSnapshotAssessment = {
  valid: boolean;
  code: "STUDENT_ASSIGNMENT_CHANGED" | "BASELINE_SCOPE_CHANGED" | null;
  reason: string | null;
};

export function assessBaselineAssignmentSnapshot(
  input: BaselineAssignmentSnapshotInput
): BaselineAssignmentSnapshotAssessment {
  if (
    input.method === "CLASS" &&
    input.currentClassId !== Number(input.scopeId)
  ) {
    return {
      valid: false,
      code: "BASELINE_SCOPE_CHANGED",
      reason:
        "The student is no longer assigned to the selected class. Review the assignment and prepare a fresh operation.",
    };
  }
  if (
    input.method === "GRADE" &&
    input.currentGradeId !== Number(input.scopeId)
  ) {
    return {
      valid: false,
      code: "BASELINE_SCOPE_CHANGED",
      reason:
        "The student is no longer assigned to the selected grade. Review the assignment and prepare a fresh operation.",
    };
  }

  if (input.sourceClassId === null) {
    if (
      input.sourceGradeId === null ||
      input.sourceGradeId !== input.currentGradeId ||
      (input.method === "INDIVIDUAL" &&
        (input.targetClassId === null ||
          input.targetGradeId !== input.currentGradeId ||
          input.targetClassId !== input.currentClassId))
    ) {
      return {
        valid: false,
        code: "STUDENT_ASSIGNMENT_CHANGED",
        reason:
          "The student's class or grade assignment changed after preview. Review the assignment and prepare a fresh operation.",
      };
    }
    return { valid: true, code: null, reason: null };
  }

  if (
    input.sourceGradeId === null ||
    input.sourceClassId !== input.currentClassId ||
    input.sourceGradeId !== input.currentGradeId
  ) {
    return {
      valid: false,
      code: "STUDENT_ASSIGNMENT_CHANGED",
      reason:
        "The student's class or grade assignment changed after preview. Review the assignment and prepare a fresh operation.",
    };
  }

  if (input.method !== "INDIVIDUAL") {
    const targetClassId = input.targetClassId ?? input.sourceClassId;
    const targetGradeId = input.targetGradeId ?? input.sourceGradeId;
    if (
      targetClassId !== input.currentClassId ||
      targetGradeId !== input.currentGradeId
    ) {
      return {
        valid: false,
        code: "STUDENT_ASSIGNMENT_CHANGED",
        reason:
          "The student's reviewed class or grade no longer matches the current assignment. Review the assignment and prepare a fresh operation.",
      };
    }
  }

  return { valid: true, code: null, reason: null };
}

export function baselineRunStatusAfterPreparation(
  candidateStatuses: readonly (
    | "PENDING"
    | "CREATED"
    | "SKIPPED"
    | "EXCEPTION"
  )[]
): "COMPLETED" | "PREPARED" {
  return candidateStatuses.includes("PENDING") ? "PREPARED" : "COMPLETED";
}

export type BaselineOperationIdentity = {
  sessionId: string;
  cutoverDate: string;
  method: "INDIVIDUAL" | "CLASS" | "GRADE" | "ALL";
  scopeId: string | null;
  individualTarget?: { classId: number; gradeId: number };
};

export function baselineOperationKey(
  identity: BaselineOperationIdentity
): string {
  return [
    identity.sessionId,
    identity.cutoverDate,
    identity.method,
    identity.scopeId ?? "*",
    identity.method === "INDIVIDUAL" && identity.individualTarget
      ? `${identity.individualTarget.classId}:${identity.individualTarget.gradeId}`
      : "",
  ].join("|");
}

export function baselineSnapshotOperationKey(
  operationKey: string,
  snapshotToken: string
): string {
  return `${operationKey}|snapshot|${snapshotToken}`;
}

export function isBaselineRunActive(
  status: "PREPARED" | "RUNNING" | "FAILED" | "COMPLETED"
): boolean {
  return status !== "COMPLETED";
}

export type BaselineSnapshotPreparationDecision =
  | "REUSE_REQUESTED_RUN"
  | "REUSE_ACTIVE_RUN"
  | "BLOCK_ACTIVE_RUN"
  | "CREATE_SNAPSHOT";

export function decideBaselineSnapshotPreparation(input: {
  freshRequested: boolean;
  requestedRunExists: boolean;
  activeRunExists: boolean;
}): BaselineSnapshotPreparationDecision {
  if (input.requestedRunExists) {
    return "REUSE_REQUESTED_RUN";
  }
  if (input.activeRunExists) {
    return input.freshRequested ? "BLOCK_ACTIVE_RUN" : "REUSE_ACTIVE_RUN";
  }
  return "CREATE_SNAPSHOT";
}

export type BaselinePreviewState =
  | "NO_CANDIDATES"
  | "CANDIDATES_NONE_ELIGIBLE"
  | "AWAITING_PROCESSING"
  | "COMPLETED_WITH_PLACEMENTS"
  | "COMPLETED_WITH_EXCEPTIONS"
  | "COMPLETED_WITH_SKIPS";

export function hasNoEligibleBaselineCandidates(input: {
  total: number;
  pending: number;
  created: number;
}): boolean {
  return input.total > 0 && input.pending === 0 && input.created === 0;
}

export function getBaselinePreviewState(input: {
  total: number;
  pending: number;
  created: number;
  skipped: number;
  exceptions: number;
  status: BaselineRunStatus;
}): BaselinePreviewState {
  if (input.total === 0) {
    return "NO_CANDIDATES";
  }
  if (input.pending > 0) {
    return "AWAITING_PROCESSING";
  }
  if (input.status === "COMPLETED" && input.created > 0) {
    return "COMPLETED_WITH_PLACEMENTS";
  }
  if (input.status === "COMPLETED" && input.exceptions > 0) {
    return "COMPLETED_WITH_EXCEPTIONS";
  }
  if (
    input.status === "COMPLETED" &&
    input.created === 0 &&
    input.skipped > 0
  ) {
    return "COMPLETED_WITH_SKIPS";
  }
  return "CANDIDATES_NONE_ELIGIBLE";
}

export function assessBaselineEligibility(
  input: BaselineEligibilityInput
): BaselineEligibility {
  if (!input.studentExists) {
    return {
      eligible: false,
      code: "STUDENT_NOT_FOUND",
      reason: "The student record no longer exists.",
    };
  }
  if (input.role !== "STUDENT" || input.applicationStatus !== "APPROVED") {
    return {
      eligible: false,
      code: "STUDENT_NOT_APPROVED",
      reason: "The student account is no longer approved.",
    };
  }
  if (!input.classAssigned) {
    return {
      eligible: false,
      code: "CLASS_NOT_ASSIGNED",
      reason: "The student has no class-arm assignment.",
    };
  }
  if (!input.classExists) {
    return {
      eligible: false,
      code: "CLASS_NOT_FOUND",
      reason: "The student's assigned class no longer exists.",
    };
  }
  if (!input.gradeExists || !input.classGradeMatches) {
    return {
      eligible: false,
      code: "CLASS_GRADE_MISMATCH",
      reason: "The student's assigned class does not belong to the assigned grade.",
    };
  }
  if (!input.classIsActive && !input.gradeIsActive) {
    return {
      eligible: false,
      code: "CLASS_INACTIVE",
      reason: "The assigned class and grade are inactive.",
    };
  }
  if (!input.classIsActive) {
    return {
      eligible: false,
      code: "CLASS_INACTIVE",
      reason: "The student's assigned class is inactive.",
    };
  }
  if (!input.gradeIsActive) {
    return {
      eligible: false,
      code: "GRADE_INACTIVE",
      reason: "The student's assigned grade is inactive.",
    };
  }
  return { eligible: true, code: null, reason: null };
}

export type BaselineCandidateDecision =
  | { status: "CREATE"; code: null; reason: null }
  | { status: "SKIPPED"; code: string; reason: string }
  | { status: "EXCEPTION"; code: string; reason: string };

export function decideBaselineCandidate(
  eligibility: BaselineEligibility,
  currentPlacementExists: boolean,
  existingBaselineStartDate: string | null,
  cutoverDate: string
): BaselineCandidateDecision {
  if (!eligibility.eligible) {
    return {
      status: "EXCEPTION",
      code: eligibility.code ?? "DATABASE_ERROR",
      reason: eligibility.reason ?? "The candidate is not eligible for baseline placement.",
    };
  }
  if (currentPlacementExists) {
    return {
      status: "SKIPPED",
      code: "CURRENT_PLACEMENT_EXISTS",
      reason: "An existing current placement was preserved.",
    };
  }
  if (existingBaselineStartDate !== null) {
    if (existingBaselineStartDate === cutoverDate) {
      return {
        status: "SKIPPED",
        code: "DUPLICATE_PLACEMENT",
        reason: "A baseline placement already exists for this session and cutover date.",
      };
    }
    return {
      status: "EXCEPTION",
      code: "BASELINE_CUTOVER_MISMATCH",
      reason: "An existing baseline placement uses a different cutover date.",
    };
  }
  return { status: "CREATE", code: null, reason: null };
}

export type BaselineRunStatus =
  | "PREPARED"
  | "RUNNING"
  | "FAILED"
  | "COMPLETED";

export function decideBaselineRunClaim(input: {
  status: BaselineRunStatus;
  leaseUntil: Date | null;
  storedToken: string | null;
  suppliedToken: string | null;
  now: Date;
}): "CLAIM" | "COMPLETED" | "ALREADY_RUNNING" | "INVALID_TOKEN" {
  if (input.status === "COMPLETED") {
    return "COMPLETED";
  }

  if (input.status === "RUNNING") {
    const leaseIsActive =
      input.leaseUntil !== null && input.leaseUntil.getTime() > input.now.getTime();
    if (leaseIsActive) {
      return input.suppliedToken === input.storedToken
        ? "CLAIM"
        : "ALREADY_RUNNING";
    }
    return input.suppliedToken === null ||
      input.suppliedToken === input.storedToken
      ? "CLAIM"
      : "INVALID_TOKEN";
  }

  return input.suppliedToken === null ? "CLAIM" : "INVALID_TOKEN";
}

export function baselineCompletionPercent(input: {
  total: number;
  created: number;
  skipped: number;
  pending: number;
  status: BaselineRunStatus;
}): number {
  if (input.total <= 0) {
    return 0;
  }
  if (input.status === "COMPLETED" && input.pending === 0) {
    return 100;
  }
  return Math.min(
    99,
    Math.floor(((input.created + input.skipped) / input.total) * 100)
  );
}
