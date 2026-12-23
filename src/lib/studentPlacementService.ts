import "server-only";

import { randomUUID } from "node:crypto";
import {
  ActivityCategory,
  ApplicationStatus,
  Prisma,
  StudentPlacementBaselineCandidateStatus,
  StudentPlacementBaselineCreationMethod,
  StudentPlacementBaselineFailureKind,
  StudentPlacementBaselineRun,
  StudentPlacementBaselineRunStatus,
  StudentPlacement,
  StudentPlacementChangeType,
  UserRole,
} from "@prisma/client";
import { z } from "zod";
import { requireActiveAccount } from "@/lib/authorization";
import { writeActivityLog } from "@/lib/activityLogService";
import prisma from "@/lib/prisma";
import {
  assessBaselineAssignmentSnapshot,
  assessBaselineEligibility,
  baselineOperationKey,
  baselineSnapshotOperationKey,
  baselineCompletionPercent,
  baselineRunStatusAfterPreparation,
  decideBaselineSnapshotPreparation,
  decideBaselineCandidate,
  decideBaselineRunClaim,
  hasExactlyOneActiveSession,
  isDateWithinSession,
} from "@/lib/studentPlacementBaselineRules";

export type StudentPlacementErrorCode =
  | "ADMIN_REQUIRED"
  | "INVALID_INPUT"
  | "STUDENT_NOT_FOUND"
  | "STUDENT_NOT_APPROVED"
  | "STUDENT_ASSIGNMENT_CHANGED"
  | "BASELINE_SCOPE_CHANGED"
  | "CLASS_NOT_FOUND"
  | "CLASS_NOT_ASSIGNED"
  | "CLASS_GRADE_MISMATCH"
  | "CLASS_INACTIVE"
  | "GRADE_INACTIVE"
  | "SESSION_NOT_FOUND"
  | "NO_ACTIVE_SESSION"
  | "SESSION_NOT_ACTIVE"
  | "SESSION_NOT_HISTORICAL"
  | "SESSION_CHANGED"
  | "SESSION_DATE_INVALID"
  | "DATE_OUTSIDE_SESSION"
  | "INVALID_DATE_RANGE"
  | "DATABASE_ERROR"
  | "CURRENT_PLACEMENT_EXISTS"
  | "DUPLICATE_CURRENT_PLACEMENT"
  | "DUPLICATE_PLACEMENT"
  | "CONCURRENT_MODIFICATION"
  | "DATABASE_CONSTRAINT"
  | "TRANSACTION_TIMEOUT"
  | "BASELINE_CUTOVER_MISMATCH"
  | "NO_CURRENT_PLACEMENT"
  | "PLACEMENT_OVERLAP"
  | "BASELINE_RUN_NOT_FOUND"
  | "BASELINE_ALREADY_RUNNING"
  | "BASELINE_CONFIRMATION_REQUIRED"
  | "BASELINE_ASSIGNMENT_UPDATE_CONFIRMATION_REQUIRED"
  | "BASELINE_INVALID_STATE";

export class StudentPlacementServiceError extends Error {
  constructor(
    readonly code: StudentPlacementErrorCode,
    message: string,
    readonly retryable = false
  ) {
    super(message);
    this.name = "StudentPlacementServiceError";
  }
}

export class StudentPlacementDatabaseError extends StudentPlacementServiceError {
  constructor(
    code: StudentPlacementErrorCode,
    message: string,
    retryable = false
  ) {
    super(code, message, retryable);
    this.name = "StudentPlacementDatabaseError";
  }
}

type DatabaseErrorInfo = {
  codes: string[];
  markers: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function collectDatabaseErrorInfo(error: unknown): DatabaseErrorInfo {
  const codes: string[] = [];
  const markers: string[] = [];
  const visited = new Set<object>();
  let current: unknown = error;

  for (let depth = 0; depth < 5 && isRecord(current); depth += 1) {
    if (visited.has(current)) {
      break;
    }
    visited.add(current);

    if (current instanceof Error) {
      markers.push(current.message);
    }
    for (const key of ["code", "sqlState"]) {
      const value = current[key];
      if (typeof value === "string") {
        codes.push(value.toUpperCase());
        markers.push(value);
      }
    }

    const meta = current.meta;
    if (isRecord(meta)) {
      for (const key of [
        "code",
        "sqlState",
        "target",
        "constraint",
        "database_error",
      ]) {
        const value = meta[key];
        if (typeof value === "string") {
          markers.push(value);
          if (key === "code" || key === "sqlState") {
            codes.push(value.toUpperCase());
          }
        } else if (Array.isArray(value)) {
          markers.push(value.join(" "));
        }
      }
    }

    current = current.cause;
  }

  return { codes, markers: markers.join(" ").toLowerCase() };
}

function mapPlacementDatabaseError(error: unknown): unknown {
  if (error instanceof StudentPlacementServiceError) {
    return error;
  }

  const info = collectDatabaseErrorInfo(error);
  const hasCode = (...codes: string[]) =>
    codes.some((code) => info.codes.includes(code));

  if (
    hasCode("P2034", "40001", "40P01") ||
    info.markers.includes("40001") ||
    info.markers.includes("40p01")
  ) {
    return new StudentPlacementDatabaseError(
      "CONCURRENT_MODIFICATION",
      "Another placement change happened at the same time. Refresh and retry.",
      true
    );
  }

  if (
    info.markers.includes("academic session dates cannot exclude existing placements")
  ) {
    return new StudentPlacementDatabaseError(
      "SESSION_DATE_INVALID",
      "The academic session dates cannot be changed because placements use them."
    );
  }

  if (
    info.markers.includes("studentplacement_validate_session_dates") ||
    info.markers.includes("placement dates must fall within their academic session")
  ) {
    return new StudentPlacementDatabaseError(
      "DATE_OUTSIDE_SESSION",
      "The placement dates must fall within the selected academic session."
    );
  }

  if (
    info.markers.includes("studentplacement_date_range_check") ||
    info.markers.includes("placement end date must be after")
  ) {
    return new StudentPlacementDatabaseError(
      "INVALID_DATE_RANGE",
      "The placement end date must be after its start date."
    );
  }

  if (
    info.markers.includes("studentplacement_createdby_admin_check") ||
    info.markers.includes("studentplacement_closedby_admin_check")
  ) {
    return new StudentPlacementDatabaseError(
      "ADMIN_REQUIRED",
      "Placement records can only be created or closed by an active, approved Admin."
    );
  }

  if (
    hasCode("P2002", "23505") ||
    info.markers.includes("23505")
  ) {
    const isCurrentPlacement = info.markers.includes(
      "studentplacement_one_current_per_student"
    ) || (
      info.markers.includes("studentid") &&
      !info.markers.includes("academicsessionid")
    );
    return new StudentPlacementDatabaseError(
      isCurrentPlacement
        ? "DUPLICATE_CURRENT_PLACEMENT"
        : "DUPLICATE_PLACEMENT",
      isCurrentPlacement
        ? "A current placement already exists. Refresh the student record before retrying."
        : "A matching placement already exists. Refresh and review the placement history.",
      false
    );
  }

  if (
    hasCode("23P01") ||
    info.markers.includes("23p01") ||
    info.markers.includes("studentplacement_no_overlapping_periods")
  ) {
    return new StudentPlacementDatabaseError(
      "PLACEMENT_OVERLAP",
      "The placement overlaps another period for this student. Review the dates before retrying."
    );
  }

  if (hasCode("P2028")) {
    return new StudentPlacementDatabaseError(
      "TRANSACTION_TIMEOUT",
      "The placement transaction timed out. No changes were committed; retry with a smaller batch.",
      true
    );
  }

  if (
    hasCode("P2025", "P2003", "23503", "P2004") ||
    info.markers.includes("foreign_key_violation")
  ) {
    return new StudentPlacementDatabaseError(
      "DATABASE_CONSTRAINT",
      "The placement violates a data-integrity rule. Verify the student, class, grade, and session records."
    );
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return new StudentPlacementDatabaseError(
      "DATABASE_ERROR",
      "The database operation failed. No placement changes were committed; retry after the database is available.",
      !(error instanceof Prisma.PrismaClientRustPanicError)
    );
  }

  return error;
}

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    if (Number(value.slice(0, 4)) < 1) {
      return false;
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  });

const idSchema = z.string().trim().min(1).max(64);
const gradeIdSchema = z.number().int().positive();
const noteSchema = z.string().trim().max(2000).optional();

const initialPlacementSchema = z.object({
  studentId: idSchema,
  classId: gradeIdSchema,
  gradeId: gradeIdSchema,
  startDate: dateOnlySchema,
  note: noteSchema,
});

const closeCurrentSchema = z.object({
  studentId: idSchema,
  endDate: dateOnlySchema,
});

const currentChangeSchema = z.object({
  studentId: idSchema,
  classId: gradeIdSchema,
  gradeId: gradeIdSchema,
  startDate: dateOnlySchema,
  changeType: z.enum([
    StudentPlacementChangeType.PROMOTION,
    StudentPlacementChangeType.TRANSFER,
    StudentPlacementChangeType.REPEAT,
    StudentPlacementChangeType.CORRECTION,
  ]),
  note: noteSchema,
});

const historicalPlacementSchema = z
  .object({
    studentId: idSchema,
    academicSessionId: idSchema,
    classId: gradeIdSchema,
    gradeId: gradeIdSchema,
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    note: noteSchema,
  })
  .refine(({ startDate, endDate }) => startDate < endDate);

const baselinePreparationSchema = z.object({
  cutoverDate: dateOnlySchema,
  method: z.enum(["INDIVIDUAL", "CLASS", "GRADE", "ALL"]),
  scopeId: idSchema.optional(),
  studentId: idSchema.optional(),
  classId: gradeIdSchema.optional(),
  gradeId: gradeIdSchema.optional(),
  freshSnapshotToken: z.string().uuid().optional(),
});

const baselineExecutionSchema = z.object({
  runId: idSchema,
  cutoverDate: dateOnlySchema,
  confirmed: z.boolean(),
  confirmStudentAssignmentUpdate: z.boolean().optional(),
  executionToken: z.string().uuid().optional(),
  batchSize: z.number().int().min(1).max(25).default(10),
});

const baselineCandidatePageSchema = z.object({
  runId: idSchema,
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(25),
  search: z.string().trim().max(100).default(""),
  status: z
    .enum(["ALL", "PENDING", "CREATED", "SKIPPED", "EXCEPTION"])
    .default("ALL"),
});

const MAX_BASELINE_BATCH_ATTEMPTS = 3;
const BASELINE_BATCH_TIMEOUT_MS = 15_000;
const BASELINE_EXECUTION_LEASE_MS = 120_000;

type LockedSession = {
  id: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
};

type LockedClass = {
  id: number;
  gradeId: number;
  classIsActive: boolean;
  gradeIsActive: boolean;
};

type LockedUser = {
  id: string;
  role: string;
  applicationStatus: string;
};

type LockedStudent = {
  id: string;
  classId: number | null;
  gradeId: number;
};

export type StudentPlacementOperations = {
  createInitial(input: unknown): Promise<StudentPlacement>;
  closeCurrent(input: unknown): Promise<StudentPlacement>;
  changeCurrent(input: unknown): Promise<StudentPlacement>;
  recordHistorical(input: unknown): Promise<StudentPlacement>;
};

export type StudentPlacementTransactionOptions = {
  timeoutMs?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
};

export type StudentPlacementBaselineReport = {
  runId: string;
  academicSessionId: string;
  sessionName: string;
  sessionStartDate: string;
  sessionEndDate: string;
  cutoverDate: string;
  method: string;
  scopeId: string | null;
  adminName: string;
  createdAt: string;
  status: StudentPlacementBaselineRunStatus;
  eligible: number;
  processed: number;
  created: number;
  skipped: number;
  exceptions: number;
  pending: number;
  databaseFailures: number;
  failedBatches: number;
  batchCount: number;
  remaining: number;
  completed: boolean;
  completionPercent: number;
  executionLeaseUntil: string | null;
  executionToken?: string;
  lastFailedBatch: {
    batchNumber: number;
    candidateCount: number;
    kind: "database" | "session" | "validation";
    code: StudentPlacementErrorCode;
    message: string;
    retryable: boolean;
    occurredAt: string;
  } | null;
  failedBatch: {
    batchNumber: number;
    candidateCount: number;
    kind: "database" | "session" | "validation";
    code: StudentPlacementErrorCode;
    message: string;
    retryable: boolean;
  } | null;
  exceptionDetailsTruncated: boolean;
  exceptionDetails: Array<{
    studentId: string;
    code: StudentPlacementErrorCode;
    reason: string;
  }>;
};

export type StudentPlacementBaselineCandidateView = {
  studentId: string;
  studentName: string;
  admissionNumber: string | null;
  className: string | null;
  classIsActive: boolean | null;
  gradeName: string | null;
  gradeIsActive: boolean | null;
  targetClassId: number | null;
  targetGradeId: number | null;
  eligibilityStatus: string;
  processingStatus: StudentPlacementBaselineCandidateStatus;
  exceptionReason: string | null;
};

export type StudentPlacementBaselineCandidatePage = {
  candidates: StudentPlacementBaselineCandidateView[];
  summary: {
    selected: number;
    eligible: number;
    existingPlacements: number;
    invalidAssignments: number;
    inactiveStructures: number;
    staleAssignments: number;
    otherExceptions: number;
  };
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

const MAX_BASELINE_EXCEPTION_DETAILS = 100;
const BASELINE_ERROR_CODES: ReadonlySet<string> = new Set([
  "ADMIN_REQUIRED",
  "INVALID_INPUT",
  "STUDENT_NOT_FOUND",
  "STUDENT_NOT_APPROVED",
  "STUDENT_ASSIGNMENT_CHANGED",
  "BASELINE_SCOPE_CHANGED",
  "CLASS_NOT_FOUND",
  "CLASS_GRADE_MISMATCH",
  "CLASS_INACTIVE",
  "GRADE_INACTIVE",
  "SESSION_NOT_FOUND",
  "NO_ACTIVE_SESSION",
  "SESSION_NOT_ACTIVE",
  "SESSION_NOT_HISTORICAL",
  "SESSION_CHANGED",
  "SESSION_DATE_INVALID",
  "DATE_OUTSIDE_SESSION",
  "INVALID_DATE_RANGE",
  "DATABASE_ERROR",
  "CURRENT_PLACEMENT_EXISTS",
  "DUPLICATE_CURRENT_PLACEMENT",
  "DUPLICATE_PLACEMENT",
  "CONCURRENT_MODIFICATION",
  "DATABASE_CONSTRAINT",
  "TRANSACTION_TIMEOUT",
  "BASELINE_CUTOVER_MISMATCH",
  "NO_CURRENT_PLACEMENT",
  "PLACEMENT_OVERLAP",
  "BASELINE_RUN_NOT_FOUND",
  "BASELINE_ALREADY_RUNNING",
  "BASELINE_CONFIRMATION_REQUIRED",
  "BASELINE_ASSIGNMENT_UPDATE_CONFIRMATION_REQUIRED",
  "BASELINE_INVALID_STATE",
]);

function isStudentPlacementErrorCode(
  value: string
): value is StudentPlacementErrorCode {
  return BASELINE_ERROR_CODES.has(value);
}

class BaselineBatchFailure {
  constructor(
    readonly error: unknown,
    readonly candidateCount: number
  ) {}
}

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new StudentPlacementServiceError(
      "INVALID_INPUT",
      "Enter valid student placement details."
    );
  }
  return parsed.data;
}

function toDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function toDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function nextDateKey(value: string): string | null {
  if (value === "9999-12-31") {
    return null;
  }
  const date = toDate(value);
  date.setUTCDate(date.getUTCDate() + 1);
  const next = toDateKey(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(next) ? next : null;
}

function sessionDateBounds(session: LockedSession): {
  start: string;
  endExclusive: string | null;
} {
  const start = toDateKey(session.startDate);
  const end = toDateKey(session.endDate);
  if (end < start) {
    throw new StudentPlacementServiceError(
      "SESSION_DATE_INVALID",
      "The academic session has an invalid date range."
    );
  }
  return { start, endExclusive: nextDateKey(end) };
}

function validateDatesWithinSession(
  session: LockedSession,
  startDate: string,
  endDate?: string
): void {
  const bounds = sessionDateBounds(session);
  if (
    !isDateWithinSession(
      startDate,
      bounds.start,
      toDateKey(session.endDate)
    )
  ) {
    throw new StudentPlacementServiceError(
      "DATE_OUTSIDE_SESSION",
      "The placement start date must fall within the academic session."
    );
  }

  if (
    endDate &&
    (endDate <= startDate ||
      (bounds.endExclusive !== null && endDate > bounds.endExclusive))
  ) {
    throw new StudentPlacementServiceError(
      endDate <= startDate ? "INVALID_DATE_RANGE" : "DATE_OUTSIDE_SESSION",
      endDate <= startDate
        ? "The placement end date must be after its start date."
        : "The placement end date must not extend beyond the academic session."
    );
  }
}

async function assertActiveAdmin(
  transaction: Prisma.TransactionClient,
  adminId: string
): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "User"
    WHERE "id" = ${adminId}
      AND "role" = 'ADMIN'
      AND "isActive" = true
      AND "applicationStatus" = 'APPROVED'
    FOR SHARE
  `;

  if (rows.length !== 1) {
    throw new StudentPlacementServiceError(
      "ADMIN_REQUIRED",
      "An active Admin account is required to manage student placements."
    );
  }
}

async function lockApprovedStudent(
  transaction: Prisma.TransactionClient,
  studentId: string
): Promise<LockedStudent> {
  const student = await transaction.student.findUnique({
    where: { id: studentId },
    select: { userId: true },
  });
  if (!student) {
    throw new StudentPlacementServiceError(
      "STUDENT_NOT_FOUND",
      "The selected student was not found."
    );
  }

  const users = await transaction.$queryRaw<LockedUser[]>`
    SELECT "id", "role"::TEXT AS "role",
      "applicationStatus"::TEXT AS "applicationStatus"
    FROM "User"
    WHERE "id" = ${student.userId}
    FOR SHARE
  `;
  if (
    users.length !== 1 ||
    users[0].role !== UserRole.STUDENT ||
    users[0].applicationStatus !== ApplicationStatus.APPROVED
  ) {
    throw new StudentPlacementServiceError(
      "STUDENT_NOT_APPROVED",
      "Placement records can only be created for approved students."
    );
  }

  const locked = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "Student"
    WHERE "id" = ${studentId}
    FOR UPDATE
  `;
  if (locked.length !== 1) {
    throw new StudentPlacementServiceError(
      "STUDENT_NOT_FOUND",
      "The selected student was not found."
    );
  }

  const currentStudent = await transaction.student.findUnique({
    where: { id: studentId },
    select: { id: true, classId: true, gradeId: true },
  });
  if (!currentStudent) {
    throw new StudentPlacementServiceError(
      "STUDENT_NOT_FOUND",
      "The selected student was not found."
    );
  }
  return currentStudent;
}

function requireAssignedClass(
  student: LockedStudent
): asserts student is LockedStudent & { classId: number } {
  if (student.classId === null) {
    throw new StudentPlacementServiceError(
      "CLASS_NOT_ASSIGNED",
      "The student has no class-arm assignment and cannot receive a baseline placement."
    );
  }
}

async function lockClass(
  transaction: Prisma.TransactionClient,
  classId: number,
  gradeId: number,
  requireActive: boolean
): Promise<void> {
  const rows = await transaction.$queryRaw<LockedClass[]>`
    SELECT c."id", c."gradeId",
      c."isActive" AS "classIsActive",
      g."isActive" AS "gradeIsActive"
    FROM "Class" AS c
    JOIN "Grade" AS g ON g."id" = c."gradeId"
    WHERE c."id" = ${classId}
    FOR SHARE OF c, g
  `;
  const selectedClass = rows[0];
  if (!selectedClass) {
    throw new StudentPlacementServiceError(
      "CLASS_NOT_FOUND",
      "The selected class was not found."
    );
  }
  if (selectedClass.gradeId !== gradeId) {
    throw new StudentPlacementServiceError(
      "CLASS_GRADE_MISMATCH",
      "The selected class does not belong to the selected grade."
    );
  }
  if (requireActive && !selectedClass.classIsActive) {
    throw new StudentPlacementServiceError(
      "CLASS_INACTIVE",
      "The selected class is inactive."
    );
  }
  if (requireActive && !selectedClass.gradeIsActive) {
    throw new StudentPlacementServiceError(
      "GRADE_INACTIVE",
      "The selected grade is inactive."
    );
  }
}

function validateCandidateAssignmentSnapshot(
  method: StudentPlacementBaselineCreationMethod,
  scopeId: string | null,
  candidate: {
    targetClassId: number | null;
    targetGradeId: number | null;
    sourceClassId: number | null;
    sourceGradeId: number | null;
  },
  student: LockedStudent
): void {
  requireAssignedClass(student);
  const assessment = assessBaselineAssignmentSnapshot({
    method,
    scopeId,
    ...candidate,
    currentClassId: student.classId,
    currentGradeId: student.gradeId,
  });
  if (!assessment.valid && assessment.code && assessment.reason) {
    throw new StudentPlacementServiceError(
      assessment.code,
      assessment.reason
    );
  }
}

async function lockSession(
  transaction: Prisma.TransactionClient,
  sessionId: string
): Promise<LockedSession> {
  const rows = await transaction.$queryRaw<LockedSession[]>`
    SELECT "id", "startDate", "endDate", "isActive"
    FROM "AcademicSession"
    WHERE "id" = ${sessionId}
    FOR SHARE
  `;
  if (rows.length !== 1) {
    throw new StudentPlacementServiceError(
      "SESSION_NOT_FOUND",
      "The selected academic session was not found."
    );
  }
  return rows[0];
}

async function lockActiveSession(
  transaction: Prisma.TransactionClient
): Promise<LockedSession> {
  const rows = await transaction.$queryRaw<LockedSession[]>`
    SELECT "id", "startDate", "endDate", "isActive"
    FROM "AcademicSession"
    WHERE "isActive" = true
    FOR SHARE
  `;
  if (!hasExactlyOneActiveSession(rows.length)) {
    throw new StudentPlacementServiceError(
      "NO_ACTIVE_SESSION",
      "An active academic session is required before recording placements."
    );
  }
  return rows[0];
}

async function assertNoOverlap(
  transaction: Prisma.TransactionClient,
  studentId: string,
  startDate: string,
  endDate?: string,
  excludingPlacementId?: string
): Promise<void> {
  const overlapping = await transaction.studentPlacement.findFirst({
    where: {
      studentId,
      ...(excludingPlacementId
        ? { id: { not: excludingPlacementId } }
        : {}),
      ...(endDate ? { startDate: { lt: toDate(endDate) } } : {}),
      OR: [{ endDate: null }, { endDate: { gt: toDate(startDate) } }],
    },
    select: { id: true },
  });
  if (overlapping) {
    throw new StudentPlacementServiceError(
      "PLACEMENT_OVERLAP",
      "The placement dates overlap another placement for this student."
    );
  }
}

async function currentPlacement(
  transaction: Prisma.TransactionClient,
  studentId: string
) {
  return transaction.studentPlacement.findFirst({
    where: { studentId, endDate: null },
    include: { academicSession: { select: { startDate: true, endDate: true } } },
  });
}

async function closeCurrentPlacement(
  transaction: Prisma.TransactionClient,
  adminId: string,
  input: unknown
): Promise<StudentPlacement> {
  const data = parseInput(closeCurrentSchema, input);
  const student = await lockApprovedStudent(transaction, data.studentId);
  const current = await currentPlacement(transaction, student.id);
  if (!current) {
    throw new StudentPlacementServiceError(
      "NO_CURRENT_PLACEMENT",
      "The student does not have a current placement to close."
    );
  }

  const session = await lockSession(
    transaction,
    current.academicSessionId
  );
  validateDatesWithinSession(session, toDateKey(current.startDate), data.endDate);
  const placement = await transaction.studentPlacement.update({
    where: { id: current.id },
    data: { endDate: toDate(data.endDate), closedById: adminId },
  });
  await writeActivityLog(
    transaction,
    { id: adminId, role: UserRole.ADMIN },
    {
      action: "student.placement.closed",
      category: ActivityCategory.STUDENTS,
      description: "Closed a student's current placement.",
      entityType: "StudentPlacement",
      entityId: placement.id,
      metadata: { academicSessionId: current.academicSessionId },
    }
  );
  return placement;
}

async function createInitialPlacement(
  transaction: Prisma.TransactionClient,
  adminId: string,
  input: unknown
): Promise<StudentPlacement> {
  const data = parseInput(initialPlacementSchema, input);
  const session = await lockActiveSession(transaction);
  validateDatesWithinSession(session, data.startDate);
  const student = await lockApprovedStudent(transaction, data.studentId);
  await lockClass(transaction, data.classId, data.gradeId, true);

  if (await currentPlacement(transaction, student.id)) {
    throw new StudentPlacementServiceError(
      "CURRENT_PLACEMENT_EXISTS",
      "The student already has a current placement."
    );
  }
  await assertNoOverlap(transaction, student.id, data.startDate);

  const placement = await transaction.studentPlacement.create({
    data: {
      studentId: student.id,
      academicSessionId: session.id,
      classId: data.classId,
      gradeId: data.gradeId,
      startDate: toDate(data.startDate),
      changeType: StudentPlacementChangeType.INITIAL,
      note: data.note || null,
      createdById: adminId,
    },
  });
  await transaction.student.update({
    where: { id: student.id },
    data: { classId: data.classId, gradeId: data.gradeId },
  });
  await writeActivityLog(
    transaction,
    { id: adminId, role: UserRole.ADMIN },
    {
      action: "student.placement.initial_created",
      category: ActivityCategory.STUDENTS,
      description: "Created an initial student placement.",
      entityType: "StudentPlacement",
      entityId: placement.id,
      metadata: {
        academicSessionId: session.id,
        classId: data.classId,
        gradeId: data.gradeId,
      },
    }
  );
  return placement;
}

async function changeCurrentPlacement(
  transaction: Prisma.TransactionClient,
  adminId: string,
  input: unknown
): Promise<StudentPlacement> {
  const data = parseInput(currentChangeSchema, input);
  const session = await lockActiveSession(transaction);
  validateDatesWithinSession(session, data.startDate);
  const student = await lockApprovedStudent(transaction, data.studentId);
  await lockClass(transaction, data.classId, data.gradeId, true);

  const previous = await currentPlacement(transaction, student.id);
  if (!previous) {
    throw new StudentPlacementServiceError(
      "NO_CURRENT_PLACEMENT",
      "The student does not have a current placement to change."
    );
  }

  const previousSession = await lockSession(
    transaction,
    previous.academicSessionId
  );
  const previousSessionEnd = sessionDateBounds(previousSession).endExclusive;
  const closeDate =
    previous.academicSessionId === session.id
      ? data.startDate
      : previousSessionEnd === null || data.startDate < previousSessionEnd
        ? data.startDate
        : previousSessionEnd;

  validateDatesWithinSession(
    previousSession,
    toDateKey(previous.startDate),
    closeDate
  );
  await assertNoOverlap(
    transaction,
    student.id,
    data.startDate,
    undefined,
    previous.id
  );

  await transaction.studentPlacement.update({
    where: { id: previous.id },
    data: { endDate: toDate(closeDate), closedById: adminId },
  });

  const placement = await transaction.studentPlacement.create({
    data: {
      studentId: student.id,
      academicSessionId: session.id,
      classId: data.classId,
      gradeId: data.gradeId,
      startDate: toDate(data.startDate),
      changeType: data.changeType,
      note: data.note || null,
      createdById: adminId,
    },
  });
  await transaction.student.update({
    where: { id: student.id },
    data: { classId: data.classId, gradeId: data.gradeId },
  });
  await writeActivityLog(
    transaction,
    { id: adminId, role: UserRole.ADMIN },
    {
      action: `student.placement.${data.changeType.toLowerCase()}`,
      category: ActivityCategory.STUDENTS,
      description: "Changed a student's placement.",
      entityType: "StudentPlacement",
      entityId: placement.id,
      metadata: {
        academicSessionId: session.id,
        previousPlacementId: previous.id,
        classId: data.classId,
        gradeId: data.gradeId,
      },
    }
  );
  return placement;
}

async function recordHistoricalPlacement(
  transaction: Prisma.TransactionClient,
  adminId: string,
  input: unknown
): Promise<StudentPlacement> {
  const data = parseInput(historicalPlacementSchema, input);
  const session = await lockSession(transaction, data.academicSessionId);
  if (session.isActive) {
    throw new StudentPlacementServiceError(
      "SESSION_NOT_ACTIVE",
      "Verified historical placements must use an inactive academic session."
    );
  }
  const activeSessions = await transaction.$queryRaw<LockedSession[]>`
    SELECT "id", "startDate", "endDate", "isActive"
    FROM "AcademicSession"
    WHERE "isActive" = true
    FOR SHARE
  `;
  if (
    activeSessions.length > 0 &&
    toDateKey(session.endDate) >= toDateKey(activeSessions[0].startDate)
  ) {
    throw new StudentPlacementServiceError(
      "SESSION_NOT_HISTORICAL",
      "The selected academic session is not earlier than the active session."
    );
  }
  validateDatesWithinSession(session, data.startDate, data.endDate);
  const student = await lockApprovedStudent(transaction, data.studentId);
  await lockClass(transaction, data.classId, data.gradeId, false);
  await assertNoOverlap(
    transaction,
    student.id,
    data.startDate,
    data.endDate
  );

  const placement = await transaction.studentPlacement.create({
    data: {
      studentId: student.id,
      academicSessionId: session.id,
      classId: data.classId,
      gradeId: data.gradeId,
      startDate: toDate(data.startDate),
      endDate: toDate(data.endDate),
      changeType: StudentPlacementChangeType.HISTORICAL,
      note: data.note || null,
      createdById: adminId,
    },
  });
  await writeActivityLog(
    transaction,
    { id: adminId, role: UserRole.ADMIN },
    {
      action: "student.placement.historical_recorded",
      category: ActivityCategory.STUDENTS,
      description: "Recorded a historical student placement.",
      entityType: "StudentPlacement",
      entityId: placement.id,
      metadata: { academicSessionId: session.id },
    }
  );
  return placement;
}

function createPlacementOperations(
  transaction: Prisma.TransactionClient,
  adminId: string
): StudentPlacementOperations {
  return {
    createInitial: (input) =>
      createInitialPlacement(transaction, adminId, input),
    closeCurrent: (input) =>
      closeCurrentPlacement(transaction, adminId, input),
    changeCurrent: (input) =>
      changeCurrentPlacement(transaction, adminId, input),
    recordHistorical: (input) =>
      recordHistoricalPlacement(transaction, adminId, input),
  };
}

export async function withAdminPlacementTransaction<T>(
  operation: (
    transaction: Prisma.TransactionClient,
    placements: StudentPlacementOperations,
    adminId: string
  ) => Promise<T>,
  options: StudentPlacementTransactionOptions = {}
): Promise<T> {
  const admin = await requireActiveAccount([UserRole.ADMIN]);
  try {
    return await prisma.$transaction(
      async (transaction) => {
        await assertActiveAdmin(transaction, admin.id);
        return operation(
          transaction,
          createPlacementOperations(transaction, admin.id),
          admin.id
        );
      },
      {
        isolationLevel:
          options.isolationLevel ??
          Prisma.TransactionIsolationLevel.Serializable,
        ...(options.timeoutMs ? { timeout: options.timeoutMs } : {}),
      }
    );
  } catch (error) {
    throw mapPlacementDatabaseError(error);
  }
}

export async function prepareStudentPlacementBaseline(
  input: unknown
): Promise<StudentPlacementBaselineReport> {
  const data = parseInput(baselinePreparationSchema, input);
  if (
    (data.method === "INDIVIDUAL" &&
      (!data.studentId || data.classId === undefined || data.gradeId === undefined)) ||
    (data.method === "CLASS" &&
      (!data.scopeId || data.gradeId === undefined)) ||
    (data.method === "GRADE" && !data.scopeId) ||
    (data.method === "ALL" && data.scopeId)
  ) {
    throw new StudentPlacementServiceError(
      "INVALID_INPUT",
      "Select the student, class, or grade required by the chosen baseline method."
    );
  }
  const run = await getOrCreateBaselineRun(data);
  return buildBaselineReport(run.id, null);
}

type BaselineBatchInput = {
  runId: string;
  sessionId: string;
  cutoverDate: string;
  batchSize: number;
  executionToken: string;
};

export async function executeStudentPlacementBaselineBatch(
  input: unknown
): Promise<StudentPlacementBaselineReport> {
  const data = parseInput(baselineExecutionSchema, input);
  if (!data.confirmed) {
    throw new StudentPlacementServiceError(
      "BASELINE_CONFIRMATION_REQUIRED",
      "Confirm the baseline run before creating placements."
    );
  }

  const run = await claimBaselineExecution(data);
  if (run.status === StudentPlacementBaselineRunStatus.COMPLETED) {
    return buildBaselineReport(run.id, null);
  }

  const executionToken = run.executionToken;
  if (!executionToken) {
    throw new StudentPlacementDatabaseError(
      "DATABASE_ERROR",
      "The baseline execution lock could not be established. Retry after refreshing the run."
    );
  }

  try {
    const updatedRun = await runBaselineBatchWithRetry({
      runId: run.id,
      sessionId: run.academicSessionId,
      cutoverDate: data.cutoverDate,
      batchSize: data.batchSize,
      executionToken,
    });
    const report = await buildBaselineReport(updatedRun.id, null);
    return report.status === StudentPlacementBaselineRunStatus.RUNNING
      ? { ...report, executionToken: updatedRun.executionToken ?? undefined }
      : report;
  } catch (error) {
    const failure =
      error instanceof BaselineBatchFailure
        ? error
        : new BaselineBatchFailure(error, 0);
    const mappedError = mapPlacementDatabaseError(failure.error);
    if (!(mappedError instanceof StudentPlacementServiceError)) {
      throw mappedError;
    }

    const kind = baselineFailureKind(mappedError);
    const failedRun = await recordBaselineBatchFailure({
      runId: run.id,
      executionToken,
      candidateCount: failure.candidateCount,
      error: mappedError,
      kind,
    });
    const failedBatch = {
      batchNumber: failedRun.batchCount + failedRun.failedBatchCount,
      candidateCount: failure.candidateCount,
      kind: kind.toLowerCase() as "database" | "session" | "validation",
      code: mappedError.code,
      message: mappedError.message,
      retryable: mappedError.retryable,
    };
    return buildBaselineReport(failedRun.id, failedBatch);
  }
}

export async function revalidateBaselineCandidate(
  input: unknown
): Promise<StudentPlacementBaselineReport> {
  const data = parseInput(
    z.object({ runId: idSchema, studentId: idSchema }),
    input
  );
  await requireActiveAccount([UserRole.ADMIN]);

  await withAdminPlacementTransaction(async (transaction) => {
    const session = await lockActiveSession(transaction);
    const runs = await transaction.$queryRaw<
      Array<{
        id: string;
        academicSessionId: string;
        cutoverDate: Date;
        creationMethod: StudentPlacementBaselineCreationMethod;
        scopeId: string | null;
        status: StudentPlacementBaselineRunStatus;
        executionLeaseUntil: Date | null;
      }>
    >`
        SELECT "id", "academicSessionId", "cutoverDate", "creationMethod",
          "scopeId", "status", "executionLeaseUntil"
      FROM "StudentPlacementBaselineRun"
      WHERE "id" = ${data.runId}
      FOR UPDATE
    `;
    const run = runs[0];
    if (!run) {
      throw new StudentPlacementServiceError(
        "BASELINE_RUN_NOT_FOUND",
        "The baseline run could not be found."
      );
    }
    if (run.status === StudentPlacementBaselineRunStatus.RUNNING) {
      if (run.executionLeaseUntil && run.executionLeaseUntil > new Date()) {
        throw new StudentPlacementServiceError(
          "BASELINE_ALREADY_RUNNING",
          "Wait for the current baseline execution to finish before revalidating candidates."
        );
      }
      await transaction.studentPlacementBaselineRun.update({
        where: { id: run.id },
        data: {
          status: StudentPlacementBaselineRunStatus.PREPARED,
          executionToken: null,
          executionLeaseUntil: null,
        },
      });
    }
    if (session.id !== run.academicSessionId) {
      throw new StudentPlacementServiceError(
        "SESSION_CHANGED",
        "The baseline session must be active before a candidate can be revalidated."
      );
    }
    const cutoverDate = toDateKey(run.cutoverDate);
    validateDatesWithinSession(session, cutoverDate);

    const candidate =
      await transaction.studentPlacementBaselineCandidate.findUnique({
        where: {
          baselineRunId_studentId: {
            baselineRunId: run.id,
            studentId: data.studentId,
          },
        },
      });
    if (!candidate || candidate.status !== StudentPlacementBaselineCandidateStatus.EXCEPTION) {
      throw new StudentPlacementServiceError(
        "BASELINE_INVALID_STATE",
        "Only exception candidates can be revalidated."
      );
    }

    let status: StudentPlacementBaselineCandidateStatus =
      StudentPlacementBaselineCandidateStatus.PENDING;
    let code: string | null = null;
    let reason: string | null = null;
    try {
      const student = await lockApprovedStudent(transaction, data.studentId);
      requireAssignedClass(student);
      if (await currentPlacement(transaction, student.id)) {
        status = StudentPlacementBaselineCandidateStatus.SKIPPED;
        code = "CURRENT_PLACEMENT_EXISTS";
        reason = "An existing current placement was preserved.";
      } else {
        validateCandidateAssignmentSnapshot(
          run.creationMethod,
          run.scopeId,
          candidate,
          student
        );
        await lockClass(
          transaction,
          candidate.targetClassId ?? student.classId,
          candidate.targetGradeId ?? student.gradeId,
          true
        );
        const existingBaseline =
          await transaction.studentPlacement.findFirst({
            where: {
              studentId: student.id,
              academicSessionId: session.id,
              changeType: StudentPlacementChangeType.BASELINE,
            },
            select: { startDate: true },
          });
        if (existingBaseline) {
          if (toDateKey(existingBaseline.startDate) !== cutoverDate) {
            throw new StudentPlacementServiceError(
              "BASELINE_CUTOVER_MISMATCH",
              "An existing baseline placement uses a different cutover date."
            );
          }
          status = StudentPlacementBaselineCandidateStatus.SKIPPED;
          code = "DUPLICATE_PLACEMENT";
          reason = "A baseline placement already exists for this session and cutover date.";
        } else {
          await assertNoOverlap(transaction, student.id, cutoverDate);
        }
      }
    } catch (error) {
      if (error instanceof StudentPlacementDatabaseError) {
        throw error;
      }
      if (!(error instanceof StudentPlacementServiceError)) {
        throw error;
      }
      if (error.code === "ADMIN_REQUIRED") {
        throw error;
      }
      status = StudentPlacementBaselineCandidateStatus.EXCEPTION;
      code = error.code;
      reason = error.message;
    }

    await transaction.studentPlacementBaselineCandidate.update({
      where: {
        baselineRunId_studentId: {
          baselineRunId: run.id,
          studentId: data.studentId,
        },
      },
      data: {
        status,
        code,
        reason,
        processedAt: new Date(),
      },
    });

    if (
      status === StudentPlacementBaselineCandidateStatus.PENDING &&
      run.status === StudentPlacementBaselineRunStatus.COMPLETED
    ) {
      await transaction.studentPlacementBaselineRun.update({
        where: { id: run.id },
        data: {
          status: StudentPlacementBaselineRunStatus.PREPARED,
          completedAt: null,
        },
      });
    }
  });

  return buildBaselineReport(data.runId, null);
}

async function getOrCreateBaselineRun(
  data: z.infer<typeof baselinePreparationSchema>
): Promise<StudentPlacementBaselineRun> {
  const cutoverDate = data.cutoverDate;
  for (let attempt = 1; attempt <= MAX_BASELINE_BATCH_ATTEMPTS; attempt += 1) {
    let observedOperationKey: string | null = null;
    try {
      return await withAdminPlacementTransaction(
        async (transaction, _placements, adminId) => {
          const session = await lockActiveSession(transaction);
          validateDatesWithinSession(session, cutoverDate);

          const scopeId =
            data.method === "INDIVIDUAL"
              ? data.studentId!
              : data.method === "ALL"
                ? null
                : data.scopeId!;
          const baseOperationKey = baselineOperationKey({
            sessionId: session.id,
            cutoverDate,
            method: data.method,
            scopeId,
            ...(data.method === "INDIVIDUAL"
              ? {
                  individualTarget: {
                    classId: data.classId!,
                    gradeId: data.gradeId!,
                  },
                }
              : {}),
          });
          const operationKey = data.freshSnapshotToken
            ? baselineSnapshotOperationKey(
                baseOperationKey,
                data.freshSnapshotToken
              )
            : baseOperationKey;
          observedOperationKey = operationKey;

          if (data.method === "INDIVIDUAL") {
            await lockClass(transaction, data.classId!, data.gradeId!, false);
            await lockApprovedStudent(transaction, data.studentId!);
          } else if (data.method === "CLASS") {
            const classId = Number(data.scopeId);
            if (!Number.isSafeInteger(classId) || classId <= 0) {
              throw new StudentPlacementServiceError(
                "INVALID_INPUT",
                "Select a valid class."
              );
            }
            await lockClass(transaction, classId, data.gradeId!, false);
          } else if (data.method === "GRADE") {
            const gradeId = Number(data.scopeId);
            const grade = Number.isSafeInteger(gradeId) && gradeId > 0
              ? await transaction.grade.findUnique({
                  where: { id: gradeId },
                  select: { isActive: true },
                })
              : null;
            if (!grade) {
              throw new StudentPlacementServiceError(
                "CLASS_NOT_FOUND",
                "The selected grade was not found."
              );
            }
          }

          await transaction.$queryRaw`
            SELECT pg_advisory_xact_lock(hashtextextended(${baseOperationKey}, 0))
          `;

          const requestedRun =
            await transaction.studentPlacementBaselineRun.findUnique({
              where: { operationKey },
            });

          const activeOperation =
            await transaction.studentPlacementBaselineRun.findFirst({
              where: {
                academicSessionId: session.id,
                cutoverDate: toDate(cutoverDate),
                creationMethod: data.method,
                scopeId,
                status: {
                  in: [
                    StudentPlacementBaselineRunStatus.PREPARED,
                    StudentPlacementBaselineRunStatus.RUNNING,
                    StudentPlacementBaselineRunStatus.FAILED,
                  ],
                },
                OR: [
                  { operationKey: baseOperationKey },
                  {
                    operationKey: {
                      startsWith: `${baseOperationKey}|snapshot|`,
                    },
                  },
                ],
              },
              orderBy: { createdAt: "desc" },
            });

          const preparationDecision = decideBaselineSnapshotPreparation({
            freshRequested: Boolean(data.freshSnapshotToken),
            requestedRunExists: Boolean(requestedRun),
            activeRunExists: Boolean(activeOperation),
          });
          if (preparationDecision === "REUSE_REQUESTED_RUN") {
            return requestedRun!;
          }
          if (preparationDecision === "REUSE_ACTIVE_RUN") {
            return activeOperation!;
          }
          if (preparationDecision === "BLOCK_ACTIVE_RUN") {
            throw new StudentPlacementServiceError(
              "BASELINE_ALREADY_RUNNING",
              "A baseline operation for this session, date, method, and scope is still active. Resume or complete it before preparing another snapshot."
            );
          }

          const created = await transaction.studentPlacementBaselineRun.create({
            data: {
              academicSessionId: session.id,
              operationKey,
              creationMethod: data.method,
              scopeId,
              cutoverDate: toDate(cutoverDate),
              createdById: adminId,
              eligibleCount: 0,
            },
          });
          const candidateScope =
            data.method === "INDIVIDUAL"
              ? Prisma.sql`AND s."id" = ${data.studentId!}`
              : data.method === "CLASS"
                ? Prisma.sql`AND s."classId" = ${Number(data.scopeId)}`
                : data.method === "GRADE"
                  ? Prisma.sql`AND s."gradeId" = ${Number(data.scopeId)}`
                  : Prisma.empty;
          const targetClass =
            data.method === "INDIVIDUAL" ? data.classId! : null;
          const targetGrade =
            data.method === "INDIVIDUAL" ? data.gradeId! : null;
          const eligibleCount = await transaction.$executeRaw(Prisma.sql`
            INSERT INTO "StudentPlacementBaselineCandidate"
                (
                  "baselineRunId", "studentId", "targetClassId", "targetGradeId",
                  "sourceClassId", "sourceGradeId"
                )
            SELECT ${created.id}, s."id",
              COALESCE(${targetClass}, s."classId"),
              COALESCE(${targetGrade}, s."gradeId"),
              s."classId", s."gradeId"
            FROM "Student" AS s
            JOIN "User" AS u ON u."id" = s."userId"
            WHERE u."role" = 'STUDENT'
              AND u."applicationStatus" = 'APPROVED'
              ${candidateScope}
            ORDER BY s."id"
          `);

          await transaction.$executeRaw`
            UPDATE "StudentPlacementBaselineCandidate" AS candidate
            SET
              "status" = 'EXCEPTION',
              "code" = 'CLASS_NOT_ASSIGNED',
              "reason" = 'The student has no class-arm assignment.',
              "processedAt" = CURRENT_TIMESTAMP
            FROM "Student" AS student
            WHERE candidate."baselineRunId" = ${created.id}
              AND candidate."studentId" = student."id"
              AND student."classId" IS NULL
              AND candidate."status" = 'PENDING'
          `;

          await transaction.$executeRaw`
            UPDATE "StudentPlacementBaselineCandidate" AS candidate
            SET
              "status" = 'EXCEPTION',
              "code" = CASE
                WHEN NOT school_class."isActive" THEN 'CLASS_INACTIVE'
                ELSE 'GRADE_INACTIVE'
              END,
              "reason" = CASE
                WHEN NOT school_class."isActive" AND NOT grade."isActive"
                  THEN 'The assigned class and grade are inactive.'
                WHEN NOT school_class."isActive"
                  THEN 'The student''s assigned class is inactive.'
                ELSE 'The student''s assigned grade is inactive.'
              END,
              "processedAt" = CURRENT_TIMESTAMP
            FROM "Student" AS student,
                 "Class" AS school_class,
                 "Grade" AS grade
            WHERE candidate."baselineRunId" = ${created.id}
              AND candidate."studentId" = student."id"
              AND school_class."id" = COALESCE(candidate."targetClassId", student."classId")
              AND school_class."gradeId" = COALESCE(candidate."targetGradeId", student."gradeId")
              AND grade."id" = COALESCE(candidate."targetGradeId", student."gradeId")
              AND candidate."status" = 'PENDING'
              AND (NOT school_class."isActive" OR NOT grade."isActive")
          `;

          await transaction.$executeRaw`
            UPDATE "StudentPlacementBaselineCandidate" AS candidate
            SET
              "status" = CASE
                WHEN placement."startDate" = ${toDate(cutoverDate)}
                  THEN 'SKIPPED'::"StudentPlacementBaselineCandidateStatus"
                ELSE 'EXCEPTION'::"StudentPlacementBaselineCandidateStatus"
              END,
              "code" = CASE
                WHEN placement."startDate" = ${toDate(cutoverDate)}
                  THEN 'DUPLICATE_PLACEMENT'
                ELSE 'BASELINE_CUTOVER_MISMATCH'
              END,
              "reason" = CASE
                WHEN placement."startDate" = ${toDate(cutoverDate)}
                  THEN 'A baseline placement already exists for this session and effective date.'
                ELSE 'An existing baseline placement for this session uses another effective date.'
              END,
              "processedAt" = CURRENT_TIMESTAMP
            FROM "StudentPlacement" AS placement
            WHERE candidate."baselineRunId" = ${created.id}
              AND candidate."status" = 'PENDING'
              AND placement."studentId" = candidate."studentId"
              AND placement."academicSessionId" = ${session.id}
              AND placement."changeType" = 'BASELINE'
          `;

          await transaction.$executeRaw`
            UPDATE "StudentPlacementBaselineCandidate" AS candidate
            SET
              "status" = 'EXCEPTION',
              "code" = 'PLACEMENT_OVERLAP',
              "reason" = 'Another placement already covers the effective date.',
              "processedAt" = CURRENT_TIMESTAMP
            WHERE candidate."baselineRunId" = ${created.id}
              AND candidate."status" = 'PENDING'
              AND NOT EXISTS (
                SELECT 1
                FROM "StudentPlacement" AS current_placement
                WHERE current_placement."studentId" = candidate."studentId"
                  AND current_placement."endDate" IS NULL
              )
              AND EXISTS (
                SELECT 1
                FROM "StudentPlacement" AS placement
                WHERE placement."studentId" = candidate."studentId"
                  AND placement."startDate" <= ${toDate(cutoverDate)}
                  AND (
                    placement."endDate" IS NULL
                    OR placement."endDate" > ${toDate(cutoverDate)}
                  )
              )
          `;

          await transaction.$executeRaw`
            UPDATE "StudentPlacementBaselineCandidate" AS candidate
            SET
              "status" = 'SKIPPED',
              "code" = 'CURRENT_PLACEMENT_EXISTS',
              "reason" = 'An existing current placement was preserved.',
              "processedAt" = CURRENT_TIMESTAMP
            WHERE candidate."baselineRunId" = ${created.id}
              AND candidate."status" = 'PENDING'
              AND EXISTS (
                SELECT 1
                FROM "StudentPlacement" AS placement
                WHERE placement."studentId" = candidate."studentId"
                  AND placement."endDate" IS NULL
              )
          `;

          const preparedCandidateStatuses =
            await transaction.studentPlacementBaselineCandidate.groupBy({
              by: ["status"],
              where: {
                baselineRunId: created.id,
              },
            });
          const preparedCandidateStatusList = preparedCandidateStatuses.map(
            ({ status }) => status
          );

          return transaction.studentPlacementBaselineRun.update({
            where: { id: created.id },
            data: {
              eligibleCount,
              status:
                baselineRunStatusAfterPreparation(preparedCandidateStatusList) ===
                "COMPLETED"
                  ? StudentPlacementBaselineRunStatus.COMPLETED
                  : StudentPlacementBaselineRunStatus.PREPARED,
              completedAt: preparedCandidateStatusList.includes(
                StudentPlacementBaselineCandidateStatus.PENDING
              )
                ? null
                : new Date(),
            },
          });
        },
        {
          timeoutMs: BASELINE_BATCH_TIMEOUT_MS,
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        }
      );
    } catch (error) {
      const mappedError = mapPlacementDatabaseError(error);
      if (
        observedOperationKey &&
        mappedError instanceof StudentPlacementDatabaseError &&
        mappedError.code === "DUPLICATE_PLACEMENT"
      ) {
        const concurrentRun =
          await prisma.studentPlacementBaselineRun.findUnique({
            where: { operationKey: observedOperationKey },
          });
        if (concurrentRun) {
          if (toDateKey(concurrentRun.cutoverDate) !== cutoverDate) {
            throw new StudentPlacementServiceError(
              "BASELINE_CUTOVER_MISMATCH",
              "A baseline run already exists for this session with a different cutover date."
            );
          }
          return concurrentRun;
        }
      }

      const canRetry =
        mappedError instanceof StudentPlacementDatabaseError &&
        mappedError.retryable &&
        attempt < MAX_BASELINE_BATCH_ATTEMPTS;
      if (!canRetry) {
        throw mappedError;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 50));
    }
  }

  throw new StudentPlacementDatabaseError(
    "CONCURRENT_MODIFICATION",
    "The baseline candidate snapshot could not be established after bounded retries. Retry the operation.",
    true
  );
}

async function claimBaselineExecution(
  input: z.infer<typeof baselineExecutionSchema>
): Promise<StudentPlacementBaselineRun> {
  return withAdminPlacementTransaction(
    async (transaction) => {
      const session = await lockActiveSession(transaction);
      validateDatesWithinSession(session, input.cutoverDate);

      const lockedRuns = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "StudentPlacementBaselineRun"
        WHERE "id" = ${input.runId}
        FOR UPDATE
      `;
      if (lockedRuns.length !== 1) {
        throw new StudentPlacementServiceError(
          "BASELINE_RUN_NOT_FOUND",
          "The baseline run could not be found."
        );
      }

      const run = await transaction.studentPlacementBaselineRun.findUnique({
        where: { id: input.runId },
      });
      if (!run) {
        throw new StudentPlacementServiceError(
          "BASELINE_RUN_NOT_FOUND",
          "The baseline run could not be found."
        );
      }
      if (run.academicSessionId !== session.id) {
        throw new StudentPlacementServiceError(
          "SESSION_CHANGED",
          "The baseline run's academic session is no longer active."
        );
      }
      if (toDateKey(run.cutoverDate) !== input.cutoverDate) {
        throw new StudentPlacementServiceError(
          "BASELINE_CUTOVER_MISMATCH",
          "Use the cutover date saved with this baseline run."
        );
      }
      if (
        run.creationMethod === StudentPlacementBaselineCreationMethod.INDIVIDUAL &&
        input.confirmStudentAssignmentUpdate !== true
      ) {
        throw new StudentPlacementServiceError(
          "BASELINE_ASSIGNMENT_UPDATE_CONFIRMATION_REQUIRED",
          "Confirm that this individual baseline will update the student's current class and grade assignment."
        );
      }

      const now = new Date();
      const claimDecision = decideBaselineRunClaim({
        status: run.status,
        leaseUntil: run.executionLeaseUntil,
        storedToken: run.executionToken,
        suppliedToken: input.executionToken ?? null,
        now,
      });
      if (claimDecision === "COMPLETED") {
        return run;
      }
      if (claimDecision === "ALREADY_RUNNING") {
        throw new StudentPlacementServiceError(
          "BASELINE_ALREADY_RUNNING",
          "This baseline run is already being processed. Refresh its status before retrying."
        );
      }
      if (claimDecision === "INVALID_TOKEN") {
        throw new StudentPlacementServiceError(
          "BASELINE_INVALID_STATE",
          "The baseline execution token is no longer valid. Refresh the run and confirm again."
        );
      }

      return transaction.studentPlacementBaselineRun.update({
        where: { id: run.id },
        data: {
          status: StudentPlacementBaselineRunStatus.RUNNING,
          executionToken: randomUUID(),
          executionLeaseUntil: new Date(
            now.getTime() + BASELINE_EXECUTION_LEASE_MS
          ),
        },
      });
    },
    { timeoutMs: BASELINE_BATCH_TIMEOUT_MS }
  );
}

function baselineFailureKind(
  error: StudentPlacementServiceError
): StudentPlacementBaselineFailureKind {
  if (
    [
      "NO_ACTIVE_SESSION",
      "SESSION_CHANGED",
      "SESSION_DATE_INVALID",
      "DATE_OUTSIDE_SESSION",
      "BASELINE_CUTOVER_MISMATCH",
    ].includes(error.code)
  ) {
    return StudentPlacementBaselineFailureKind.SESSION;
  }
  if (
    [
      "INVALID_DATE_RANGE",
      "CLASS_NOT_FOUND",
      "CLASS_GRADE_MISMATCH",
      "CLASS_INACTIVE",
      "GRADE_INACTIVE",
      "STUDENT_ASSIGNMENT_CHANGED",
      "BASELINE_SCOPE_CHANGED",
      "STUDENT_NOT_FOUND",
      "STUDENT_NOT_APPROVED",
      "PLACEMENT_OVERLAP",
    ].includes(error.code)
  ) {
    return StudentPlacementBaselineFailureKind.VALIDATION;
  }
  return StudentPlacementBaselineFailureKind.DATABASE;
}

async function recordBaselineBatchFailure(input: {
  runId: string;
  executionToken: string;
  candidateCount: number;
  error: StudentPlacementServiceError;
  kind: StudentPlacementBaselineFailureKind;
}): Promise<StudentPlacementBaselineRun> {
  return withAdminPlacementTransaction(async (transaction) => {
    const lockedRuns = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "StudentPlacementBaselineRun"
      WHERE "id" = ${input.runId}
      FOR UPDATE
    `;
    if (lockedRuns.length !== 1) {
      throw new StudentPlacementServiceError(
        "BASELINE_RUN_NOT_FOUND",
        "The baseline run could not be found while recording the failed batch."
      );
    }

    const run = await transaction.studentPlacementBaselineRun.findUnique({
      where: { id: input.runId },
    });
    if (!run || run.executionToken !== input.executionToken) {
      throw new StudentPlacementServiceError(
        "BASELINE_INVALID_STATE",
        "This request no longer owns the baseline execution lock."
      );
    }

    return transaction.studentPlacementBaselineRun.update({
      where: { id: run.id },
      data: {
        status: StudentPlacementBaselineRunStatus.FAILED,
        executionToken: null,
        executionLeaseUntil: null,
        failedBatchCount: { increment: 1 },
        ...(input.kind === StudentPlacementBaselineFailureKind.DATABASE
          ? { databaseFailureCount: { increment: 1 } }
          : {}),
        lastFailedBatchCandidateCount: input.candidateCount,
        lastFailedBatchKind: input.kind,
        lastFailedBatchCode: input.error.code,
        lastFailedBatchMessage: input.error.message,
        lastFailedBatchRetryable: input.error.retryable,
        lastFailedBatchAt: new Date(),
      },
    });
  });
}

async function runBaselineBatch(
  input: BaselineBatchInput
): Promise<StudentPlacementBaselineRun> {
  let candidateCount = 0;
  try {
    return await withAdminPlacementTransaction(
      async (transaction, _placements, adminId) => {
        const session = await lockActiveSession(transaction);
        if (session.id !== input.sessionId) {
          throw new StudentPlacementServiceError(
            "SESSION_CHANGED",
            "The active academic session changed during baseline processing. Resume after confirming the intended session."
          );
        }
        validateDatesWithinSession(session, input.cutoverDate);

        const lockedRuns = await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "StudentPlacementBaselineRun"
          WHERE "id" = ${input.runId}
          FOR UPDATE
        `;
        if (lockedRuns.length !== 1) {
          throw new StudentPlacementDatabaseError(
            "DATABASE_ERROR",
            "The baseline run could not be found. Verify the pending placement migration before retrying."
          );
        }

        const run = await transaction.studentPlacementBaselineRun.findUnique({
          where: { id: input.runId },
        });
        if (!run) {
          throw new StudentPlacementDatabaseError(
            "DATABASE_ERROR",
            "The baseline run could not be found. Verify the pending placement migration before retrying."
          );
        }
        if (toDateKey(run.cutoverDate) !== input.cutoverDate) {
          throw new StudentPlacementServiceError(
            "BASELINE_CUTOVER_MISMATCH",
            "The baseline run uses a different cutover date. Resume it with its original date."
          );
        }
        if (run.status === StudentPlacementBaselineRunStatus.COMPLETED) {
          return run;
        }
        if (
          run.status !== StudentPlacementBaselineRunStatus.RUNNING ||
          run.executionToken !== input.executionToken ||
          !run.executionLeaseUntil ||
          run.executionLeaseUntil <= new Date()
        ) {
          throw new StudentPlacementServiceError(
            "BASELINE_INVALID_STATE",
            "The baseline execution lease expired or belongs to another request. Refresh and resume the run."
          );
        }

        const candidates =
          await transaction.studentPlacementBaselineCandidate.findMany({
            where: {
              baselineRunId: run.id,
              status: StudentPlacementBaselineCandidateStatus.PENDING,
            },
            orderBy: { studentId: "asc" },
            take: input.batchSize,
            select: {
              studentId: true,
              targetClassId: true,
              targetGradeId: true,
              sourceClassId: true,
              sourceGradeId: true,
            },
          });
        candidateCount = candidates.length;
        if (candidateCount === 0) {
          return transaction.studentPlacementBaselineRun.update({
            where: { id: run.id },
            data: {
              status: StudentPlacementBaselineRunStatus.COMPLETED,
              completedAt: new Date(),
              executionToken: null,
              executionLeaseUntil: null,
            },
          });
        }

        for (const candidate of candidates) {
          const { studentId } = candidate;
          let status: StudentPlacementBaselineCandidateStatus =
            StudentPlacementBaselineCandidateStatus.PENDING;
          let code: string | null = null;
          let reason: string | null = null;
          try {
            const student = await lockApprovedStudent(transaction, studentId);
            requireAssignedClass(student);
            const existingCurrent = await currentPlacement(
              transaction,
              student.id
            );
            if (existingCurrent) {
              status = StudentPlacementBaselineCandidateStatus.SKIPPED;
              code = "CURRENT_PLACEMENT_EXISTS";
              reason = "An existing current placement was preserved.";
            } else {
              validateCandidateAssignmentSnapshot(
                run.creationMethod,
                run.scopeId,
                candidate,
                student
              );
              const targetClassId = candidate.targetClassId ?? student.classId;
              const targetGradeId = candidate.targetGradeId ?? student.gradeId;
              await lockClass(
                transaction,
                targetClassId,
                targetGradeId,
                true
              );
            const existingBaseline =
              await transaction.studentPlacement.findFirst({
                where: {
                  studentId: student.id,
                  academicSessionId: session.id,
                  changeType: StudentPlacementChangeType.BASELINE,
                },
                select: { startDate: true },
              });
            const decision = decideBaselineCandidate(
              { eligible: true, code: null, reason: null },
              false,
              existingBaseline ? toDateKey(existingBaseline.startDate) : null,
              input.cutoverDate
            );
            if (decision.status === "CREATE") {
              await assertNoOverlap(
                transaction,
                student.id,
                input.cutoverDate
              );
              const placement = await transaction.studentPlacement.create({
                data: {
                  studentId: student.id,
                  academicSessionId: session.id,
                  classId: targetClassId,
                  gradeId: targetGradeId,
                  startDate: toDate(input.cutoverDate),
                  changeType: StudentPlacementChangeType.BASELINE,
                  note: `Baseline cutover ${input.cutoverDate}; earlier placement history was not inferred.`,
                  createdById: adminId,
                },
              });
              if (run.creationMethod === "INDIVIDUAL") {
                await transaction.student.update({
                  where: { id: student.id },
                  data: { classId: targetClassId, gradeId: targetGradeId },
                });
              }
              await writeActivityLog(
                transaction,
                { id: adminId, role: UserRole.ADMIN },
                {
                  action: "student.placement.baseline_created",
                  category: ActivityCategory.STUDENTS,
                  description: "Created a baseline student placement.",
                  entityType: "StudentPlacement",
                  entityId: placement.id,
                  metadata: {
                    academicSessionId: session.id,
                    creationMethod: run.creationMethod,
                    classId: targetClassId,
                    gradeId: targetGradeId,
                  },
                }
              );
              status = StudentPlacementBaselineCandidateStatus.CREATED;
            } else {
              status =
                decision.status === "SKIPPED"
                  ? StudentPlacementBaselineCandidateStatus.SKIPPED
                  : StudentPlacementBaselineCandidateStatus.EXCEPTION;
              code = decision.code;
              reason = decision.reason;
            }
            }
          } catch (error) {
            if (error instanceof StudentPlacementDatabaseError) {
              throw error;
            }
            if (!(error instanceof StudentPlacementServiceError)) {
              throw error;
            }
            if (error.code === "ADMIN_REQUIRED") {
              throw error;
            }
            status = StudentPlacementBaselineCandidateStatus.EXCEPTION;
            code = error.code;
            reason = error.message;
          }

          await transaction.studentPlacementBaselineCandidate.update({
            where: {
              baselineRunId_studentId: {
                baselineRunId: run.id,
                studentId,
              },
            },
            data: {
              status,
              code,
              reason,
              processedAt: new Date(),
            },
          });
        }

        const remainingCandidates =
          await transaction.studentPlacementBaselineCandidate.count({
            where: {
              baselineRunId: run.id,
              status: StudentPlacementBaselineCandidateStatus.PENDING,
            },
          });

        return transaction.studentPlacementBaselineRun.update({
          where: { id: run.id },
          data: {
            batchCount: { increment: 1 },
            ...(remainingCandidates === 0
              ? {
                  status: StudentPlacementBaselineRunStatus.COMPLETED,
                  completedAt: new Date(),
                  executionToken: null,
                  executionLeaseUntil: null,
                }
              : {
                  executionLeaseUntil: new Date(
                    Date.now() + BASELINE_EXECUTION_LEASE_MS
                  ),
                }),
          },
        });
      },
      { timeoutMs: BASELINE_BATCH_TIMEOUT_MS }
    );
  } catch (error) {
    throw new BaselineBatchFailure(error, candidateCount);
  }
}

async function runBaselineBatchWithRetry(
  input: BaselineBatchInput
): Promise<StudentPlacementBaselineRun> {
  let lastCandidateCount = 0;
  for (let attempt = 1; attempt <= MAX_BASELINE_BATCH_ATTEMPTS; attempt += 1) {
    try {
      return await runBaselineBatch(input);
    } catch (error) {
      const failure =
        error instanceof BaselineBatchFailure
          ? error
          : new BaselineBatchFailure(error, 0);
      lastCandidateCount = failure.candidateCount;
      const mappedError = mapPlacementDatabaseError(failure.error);
      const canRetry =
        mappedError instanceof StudentPlacementDatabaseError &&
        mappedError.retryable &&
        attempt < MAX_BASELINE_BATCH_ATTEMPTS;
      if (!canRetry) {
        throw new BaselineBatchFailure(mappedError, failure.candidateCount);
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 50));
    }
  }

  throw new BaselineBatchFailure(
    new StudentPlacementDatabaseError(
      "CONCURRENT_MODIFICATION",
      "The baseline batch could not complete after bounded retries. Resume the operation; completed batches remain safe.",
      true
    ),
    lastCandidateCount
  );
}

async function buildBaselineReport(
  runId: string,
  failedBatch: StudentPlacementBaselineReport["failedBatch"]
): Promise<StudentPlacementBaselineReport> {
  const [run, counts, exceptions] = await prisma.$transaction(
    async (transaction) => {
      await transaction.$executeRaw`SET TRANSACTION READ ONLY`;
      const currentRun =
        await transaction.studentPlacementBaselineRun.findUnique({
          where: { id: runId },
          include: {
            academicSession: {
              select: { name: true, startDate: true, endDate: true },
            },
            createdBy: { select: { name: true, username: true } },
          },
        });
      if (!currentRun) {
        throw new StudentPlacementDatabaseError(
          "DATABASE_ERROR",
          "The baseline run could not be found while preparing its report."
        );
      }
      const grouped =
        await transaction.studentPlacementBaselineCandidate.groupBy({
          by: ["status"],
          where: { baselineRunId: currentRun.id },
          _count: { _all: true },
        });
      const details =
        await transaction.studentPlacementBaselineCandidate.findMany({
          where: {
            baselineRunId: currentRun.id,
            status: StudentPlacementBaselineCandidateStatus.EXCEPTION,
          },
          orderBy: { studentId: "asc" },
          take: MAX_BASELINE_EXCEPTION_DETAILS,
          select: { studentId: true, code: true, reason: true },
        });
      return [currentRun, grouped, details] as const;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
  );

  const countFor = (status: StudentPlacementBaselineCandidateStatus) =>
    counts.find((item) => item.status === status)?._count._all ?? 0;
  const created = countFor(StudentPlacementBaselineCandidateStatus.CREATED);
  const skipped = countFor(StudentPlacementBaselineCandidateStatus.SKIPPED);
  const exceptionsCount = countFor(
    StudentPlacementBaselineCandidateStatus.EXCEPTION
  );
  const pending = countFor(StudentPlacementBaselineCandidateStatus.PENDING);
  const processed = created + skipped + exceptionsCount;
  const completed =
    run.status === StudentPlacementBaselineRunStatus.COMPLETED &&
    pending === 0 &&
    processed === run.eligibleCount;
  const lastFailedBatch =
    run.lastFailedBatchKind &&
    run.lastFailedBatchCandidateCount !== null &&
    run.lastFailedBatchCode &&
    run.lastFailedBatchMessage &&
    run.lastFailedBatchRetryable !== null &&
    run.lastFailedBatchAt
      ? {
          batchNumber: run.batchCount + run.failedBatchCount,
          candidateCount: run.lastFailedBatchCandidateCount,
          kind: run.lastFailedBatchKind.toLowerCase() as
            | "database"
            | "session"
            | "validation",
          code: isStudentPlacementErrorCode(run.lastFailedBatchCode)
            ? run.lastFailedBatchCode
            : "DATABASE_ERROR",
          message: run.lastFailedBatchMessage,
          retryable: run.lastFailedBatchRetryable,
          occurredAt: run.lastFailedBatchAt.toISOString(),
        }
      : null;

  return {
    runId: run.id,
    academicSessionId: run.academicSessionId,
    sessionName: run.academicSession.name,
    sessionStartDate: toDateKey(run.academicSession.startDate),
    sessionEndDate: toDateKey(run.academicSession.endDate),
    cutoverDate: toDateKey(run.cutoverDate),
    method: run.creationMethod,
    scopeId: run.scopeId,
    adminName: run.createdBy.name ?? run.createdBy.username,
    createdAt: run.createdAt.toISOString(),
    status: run.status,
    eligible: run.eligibleCount,
    processed,
    created,
    skipped,
    exceptions: exceptionsCount,
    pending,
    databaseFailures: run.databaseFailureCount,
    failedBatches: run.failedBatchCount,
    batchCount: run.batchCount,
    remaining: pending,
    completed,
    completionPercent: baselineCompletionPercent({
      total: run.eligibleCount,
      created,
      skipped,
      pending,
      status: run.status,
    }),
    executionLeaseUntil: run.executionLeaseUntil?.toISOString() ?? null,
    lastFailedBatch,
    failedBatch: failedBatch ?? lastFailedBatch,
    exceptionDetailsTruncated: exceptionsCount > exceptions.length,
    exceptionDetails: exceptions.map((exception) => ({
      studentId: exception.studentId,
      code:
        exception.code && isStudentPlacementErrorCode(exception.code)
          ? exception.code
          : "DATABASE_ERROR",
      reason: exception.reason ?? "The candidate could not be processed.",
    })),
  };
}

export type StudentPlacementBaselineRunSummary = {
  id: string;
  academicSessionId: string;
  sessionName: string;
  cutoverDate: string;
  method: string;
  scopeId: string | null;
  adminName: string;
  createdAt: string;
  eligibleCount: number;
  status: StudentPlacementBaselineRunStatus;
  failedBatchCount: number;
  executionLeaseUntil: string | null;
  updatedAt: string;
};

export type StudentPlacementBaselineManagementData = {
  activeSession: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
  } | null;
  runs: StudentPlacementBaselineRunSummary[];
};

export type StudentPlacementBaselineSelectors = {
  grades: Array<{ id: number; name: string; isActive: boolean }>;
  classes: Array<{
    id: number;
    name: string;
    gradeId: number;
    isActive: boolean;
    gradeIsActive: boolean;
  }>;
};

export type StudentPlacementBaselinePageData = {
  management: StudentPlacementBaselineManagementData;
  selectors: StudentPlacementBaselineSelectors;
};

export type ApprovedBaselineStudentOption = {
  id: string;
  name: string;
  admissionNumber: string | null;
  classId: number | null;
  className: string | null;
  classIsActive: boolean | null;
  gradeId: number;
  gradeName: string;
  gradeIsActive: boolean;
};

async function readBaselineManagementData(
  transaction: Prisma.TransactionClient
): Promise<StudentPlacementBaselineManagementData> {
  const activeSession = await transaction.academicSession.findFirst({
    where: { isActive: true },
    select: { id: true, name: true, startDate: true, endDate: true },
  });
  const runs = await transaction.studentPlacementBaselineRun.findMany({
    orderBy: { updatedAt: "desc" },
    take: 20,
    include: {
      academicSession: {
        select: { name: true },
      },
      createdBy: { select: { name: true, username: true } },
    },
  });
  return {
    activeSession: activeSession
      ? {
          id: activeSession.id,
          name: activeSession.name,
          startDate: toDateKey(activeSession.startDate),
          endDate: toDateKey(activeSession.endDate),
        }
      : null,
    runs: runs.map((run) => ({
      id: run.id,
      academicSessionId: run.academicSessionId,
      sessionName: run.academicSession.name,
      cutoverDate: toDateKey(run.cutoverDate),
      method: run.creationMethod,
      scopeId: run.scopeId,
      adminName: run.createdBy.name ?? run.createdBy.username,
      createdAt: run.createdAt.toISOString(),
      eligibleCount: run.eligibleCount,
      status: run.status,
      failedBatchCount: run.failedBatchCount,
      executionLeaseUntil: run.executionLeaseUntil?.toISOString() ?? null,
      updatedAt: run.updatedAt.toISOString(),
    })),
  };
}

async function readBaselineSelectors(
  transaction: Prisma.TransactionClient
): Promise<StudentPlacementBaselineSelectors> {
  const grades = await transaction.grade.findMany({
    orderBy: { level: "asc" },
    select: { id: true, displayName: true, isActive: true },
  });
  const classes = await transaction.class.findMany({
    orderBy: [{ gradeId: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      gradeId: true,
      isActive: true,
      grade: { select: { isActive: true } },
    },
  });
  return {
    grades: grades.map((grade) => ({
      id: grade.id,
      name: grade.displayName,
      isActive: grade.isActive,
    })),
    classes: classes.map((schoolClass) => ({
      id: schoolClass.id,
      name: schoolClass.name,
      gradeId: schoolClass.gradeId,
      isActive: schoolClass.isActive,
      gradeIsActive: schoolClass.grade.isActive,
    })),
  };
}

async function withBaselineReadTransaction<T>(
  operation: (transaction: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  try {
    return await prisma.$transaction(
      async (transaction) => {
        await transaction.$executeRaw`SET TRANSACTION READ ONLY`;
        return await operation(transaction);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
    );
  } catch (error) {
    const mappedError = mapPlacementDatabaseError(error);
    if (mappedError instanceof StudentPlacementServiceError) {
      throw new StudentPlacementDatabaseError(
        "DATABASE_ERROR",
        "Baseline data could not be loaded. Please retry.",
        mappedError instanceof StudentPlacementDatabaseError &&
          mappedError.retryable
      );
    }
    throw mappedError;
  }
}

export async function getStudentPlacementBaselineManagementData(): Promise<StudentPlacementBaselineManagementData> {
  await requireActiveAccount([UserRole.ADMIN]);
  return withBaselineReadTransaction(readBaselineManagementData);
}

export async function getStudentPlacementBaselineSelectors(): Promise<StudentPlacementBaselineSelectors> {
  await requireActiveAccount([UserRole.ADMIN]);
  return withBaselineReadTransaction(readBaselineSelectors);
}

export async function getStudentPlacementBaselinePageData(): Promise<StudentPlacementBaselinePageData> {
  await requireActiveAccount([UserRole.ADMIN]);
  return withBaselineReadTransaction(async (transaction) => ({
    management: await readBaselineManagementData(transaction),
    selectors: await readBaselineSelectors(transaction),
  }));
}

export async function searchApprovedBaselineStudents(
  input: unknown
): Promise<ApprovedBaselineStudentOption[]> {
  await requireActiveAccount([UserRole.ADMIN]);
  const query = parseInput(
    z.object({ search: z.string().trim().min(1).max(100) }),
    input
  );
  const students = await prisma.student.findMany({
    where: {
      user: {
        role: UserRole.STUDENT,
        applicationStatus: ApplicationStatus.APPROVED,
      },
      OR: [
        { surname: { contains: query.search, mode: "insensitive" } },
        { otherName: { contains: query.search, mode: "insensitive" } },
        { admissionNumber: { contains: query.search, mode: "insensitive" } },
      ],
    },
    orderBy: [{ surname: "asc" }, { admissionNumber: "asc" }],
    take: 20,
    select: {
      id: true,
      surname: true,
      otherName: true,
      admissionNumber: true,
      classId: true,
      gradeId: true,
      class: {
        select: { name: true, isActive: true },
      },
      grade: {
        select: { displayName: true, isActive: true },
      },
    },
  });
  return students.map((student) => ({
    id: student.id,
    name: [student.surname, student.otherName].filter(Boolean).join(" "),
    admissionNumber: student.admissionNumber,
    classId: student.classId,
    className: student.class?.name ?? null,
    classIsActive: student.class?.isActive ?? null,
    gradeId: student.gradeId,
    gradeName: student.grade.displayName,
    gradeIsActive: student.grade.isActive,
  }));
}

export async function getStudentPlacementBaselineReport(
  runId: string
): Promise<StudentPlacementBaselineReport> {
  await requireActiveAccount([UserRole.ADMIN]);
  const parsedRunId = parseInput(idSchema, runId);
  return buildBaselineReport(parsedRunId, null);
}

export async function getStudentPlacementBaselineCandidates(
  input: unknown
): Promise<StudentPlacementBaselineCandidatePage> {
  await requireActiveAccount([UserRole.ADMIN]);
  const query = parseInput(baselineCandidatePageSchema, input);
  const filters: Prisma.Sql[] = [
    Prisma.sql`candidate."baselineRunId" = ${query.runId}`,
  ];
  const summaryWhere = Prisma.sql`candidate."baselineRunId" = ${query.runId}`;
  if (query.status !== "ALL") {
    filters.push(
      Prisma.sql`candidate."status"::text = ${query.status}`
    );
  }
  if (query.search) {
    const pattern = `%${query.search}%`;
    filters.push(Prisma.sql`(
      student."surname" ILIKE ${pattern}
      OR COALESCE(student."otherName", '') ILIKE ${pattern}
      OR student."admissionNumber" ILIKE ${pattern}
      OR candidate."studentId" ILIKE ${pattern}
      OR COALESCE(school_class."name", '') ILIKE ${pattern}
      OR COALESCE(grade."displayName", '') ILIKE ${pattern}
    )`);
  }
  const where = Prisma.join(filters, " AND ");
  const offset = (query.page - 1) * query.pageSize;

  const [total, summary, rows] = await prisma.$transaction(
    async (transaction) => {
      await transaction.$executeRaw`SET TRANSACTION READ ONLY`;
      const [totals, summaryRows, candidates] = await Promise.all([
        transaction.$queryRaw<Array<{ total: number }>>(Prisma.sql`
          SELECT count(*)::integer AS total
          FROM "StudentPlacementBaselineCandidate" AS candidate
          LEFT JOIN "Student" AS student ON student."id" = candidate."studentId"
          LEFT JOIN "Class" AS school_class
            ON school_class."id" = COALESCE(candidate."targetClassId", student."classId")
          LEFT JOIN "Grade" AS grade
            ON grade."id" = COALESCE(candidate."targetGradeId", student."gradeId")
          WHERE ${where}
        `),
        transaction.$queryRaw<Array<{
          selected: number;
          eligible: number;
          existingPlacements: number;
          invalidAssignments: number;
          inactiveStructures: number;
          staleAssignments: number;
          otherExceptions: number;
        }>>(Prisma.sql`
          SELECT
            count(*)::integer AS selected,
            count(*) FILTER (
              WHERE candidate."status" = 'PENDING'
            )::integer AS eligible,
            count(*) FILTER (
              WHERE candidate."code" IN ('CURRENT_PLACEMENT_EXISTS', 'DUPLICATE_PLACEMENT')
            )::integer AS "existingPlacements",
            count(*) FILTER (
              WHERE candidate."code" IN ('CLASS_NOT_ASSIGNED', 'CLASS_NOT_FOUND', 'CLASS_GRADE_MISMATCH', 'GRADE_INACTIVE_ASSIGNMENT')
            )::integer AS "invalidAssignments",
            count(*) FILTER (
              WHERE candidate."code" IN ('CLASS_INACTIVE', 'GRADE_INACTIVE')
            )::integer AS "inactiveStructures",
            count(*) FILTER (
              WHERE candidate."code" IN (
                'STUDENT_ASSIGNMENT_CHANGED', 'BASELINE_SCOPE_CHANGED'
              )
            )::integer AS "staleAssignments",
            count(*) FILTER (
              WHERE candidate."status" = 'EXCEPTION'
                AND candidate."code" NOT IN (
                  'CLASS_NOT_ASSIGNED', 'CLASS_NOT_FOUND', 'CLASS_GRADE_MISMATCH',
                  'GRADE_INACTIVE_ASSIGNMENT', 'CLASS_INACTIVE', 'GRADE_INACTIVE',
                  'STUDENT_ASSIGNMENT_CHANGED', 'BASELINE_SCOPE_CHANGED'
                )
            )::integer AS "otherExceptions"
          FROM "StudentPlacementBaselineCandidate" AS candidate
          WHERE ${summaryWhere}
        `),
        transaction.$queryRaw<
          Array<{
            studentId: string;
            studentExists: boolean;
            surname: string | null;
            otherName: string | null;
            admissionNumber: string | null;
            role: string | null;
            applicationStatus: string | null;
            classId: number | null;
            classGradeId: number | null;
            className: string | null;
            classIsActive: boolean | null;
            gradeId: number | null;
            gradeName: string | null;
            gradeIsActive: boolean | null;
            currentPlacementExists: boolean;
            processingStatus: StudentPlacementBaselineCandidateStatus;
            exceptionReason: string | null;
            targetClassId: number | null;
            targetGradeId: number | null;
          }>
        >(
          Prisma.sql`
            SELECT candidate."studentId",
              student."id" IS NOT NULL AS "studentExists",
              student."surname", student."otherName",
              student."admissionNumber",
              account."role"::text AS "role",
              account."applicationStatus"::text AS "applicationStatus",
              student."classId", school_class."gradeId" AS "classGradeId",
              school_class."name" AS "className",
              school_class."isActive" AS "classIsActive",
              student."gradeId", grade."displayName" AS "gradeName",
              grade."isActive" AS "gradeIsActive",
              EXISTS (
                SELECT 1 FROM "StudentPlacement" AS placement
                WHERE placement."studentId" = candidate."studentId"
                  AND placement."endDate" IS NULL
              ) AS "currentPlacementExists",
              candidate."status" AS "processingStatus",
              candidate."reason" AS "exceptionReason",
              candidate."targetClassId", candidate."targetGradeId"
            FROM "StudentPlacementBaselineCandidate" AS candidate
            LEFT JOIN "Student" AS student ON student."id" = candidate."studentId"
            LEFT JOIN "User" AS account ON account."id" = student."userId"
            LEFT JOIN "Class" AS school_class
              ON school_class."id" = COALESCE(candidate."targetClassId", student."classId")
            LEFT JOIN "Grade" AS grade
              ON grade."id" = COALESCE(candidate."targetGradeId", student."gradeId")
            WHERE ${where}
            ORDER BY student."surname" NULLS LAST, student."admissionNumber" NULLS LAST,
              candidate."studentId"
            LIMIT ${query.pageSize} OFFSET ${offset}
          `
        ),
      ]);
      return [
        totals[0]?.total ?? 0,
        summaryRows[0] ?? {
          selected: 0,
          eligible: 0,
          existingPlacements: 0,
          invalidAssignments: 0,
          inactiveStructures: 0,
          staleAssignments: 0,
          otherExceptions: 0,
        },
        candidates,
      ] as const;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
  );

  return {
    candidates: rows.map((row) => {
      const eligibility = assessBaselineEligibility({
        studentExists: row.studentExists,
        role: row.role,
        applicationStatus: row.applicationStatus,
        classAssigned: row.classId !== null,
        classExists: row.className !== null,
        gradeExists: row.gradeIsActive !== null,
        classGradeMatches:
          row.classGradeId !== null &&
          row.classGradeId === (row.targetGradeId ?? row.gradeId),
        classIsActive: row.classIsActive === true,
        gradeIsActive: row.gradeIsActive === true,
      });
      return {
        studentId: row.studentId,
        studentName: row.studentExists
          ? [row.surname, row.otherName].filter(Boolean).join(" ")
          : "Student record missing",
        admissionNumber: row.admissionNumber,
        className: row.className,
        classIsActive: row.classIsActive,
        gradeName: row.gradeName,
        gradeIsActive: row.gradeIsActive,
        targetClassId: row.targetClassId,
        targetGradeId: row.targetGradeId,
        eligibilityStatus: row.currentPlacementExists && eligibility.eligible
          ? "CURRENT_PLACEMENT_EXISTS"
          : eligibility.eligible
            ? "ELIGIBLE"
            : eligibility.code ?? "DATABASE_ERROR",
        processingStatus: row.processingStatus,
        exceptionReason:
          row.exceptionReason ??
          (eligibility.eligible ? null : eligibility.reason),
      };
    }),
    summary,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}
