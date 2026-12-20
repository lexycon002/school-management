import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const {
  accountCheck,
  logActivity,
  prisma,
  transaction,
} = vi.hoisted(() => {
  const transaction = {
    exam: { findUnique: vi.fn() },
    assignment: { findUnique: vi.fn() },
    academicSession: { findUnique: vi.fn() },
    student: { findFirst: vi.fn() },
    result: { create: vi.fn(), findFirst: vi.fn() },
  };
  return {
    accountCheck: vi.fn(),
    logActivity: vi.fn(),
    prisma: { $transaction: vi.fn() },
    transaction,
  };
});

vi.mock("@/lib/prisma", () => ({ default: prisma }));
vi.mock("@/lib/authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requireActiveAccount: accountCheck,
}));
vi.mock("@/lib/activityLogService", () => ({
  writeActivityLog: logActivity,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createAssessmentResult } from "./assessmentResultActions";

const completeBands = [
  { id: "band-f", minimumScore: 0, maximumScore: 39, code: "F9", interpretation: "Fail" },
  { id: "band-c", minimumScore: 40, maximumScore: 74, code: "C4", interpretation: "Credit" },
  { id: "band-a", minimumScore: 75, maximumScore: 100, code: "A1", interpretation: "Excellent" },
];

const resultInput = {
  assessmentType: "EXAM",
  assessmentId: 7,
  studentId: "student-1",
  academicSessionId: "session-1",
  score: 82,
};

describe("createAssessmentResult", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accountCheck.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
    transaction.exam.findUnique.mockResolvedValue({
      id: 7,
      title: "Mathematics",
      startTime: new Date("2026-10-10T09:00:00.000Z"),
      lesson: { classId: 15, teacher: { userId: "teacher-1" } },
    });
    transaction.assignment.findUnique.mockResolvedValue({
      id: 9,
      title: "Algebra homework",
      dueDate: new Date("2026-10-12T23:00:00.000Z"),
      lesson: { classId: 15, teacher: { userId: "teacher-1" } },
    });
    transaction.academicSession.findUnique.mockResolvedValue({
      id: "session-1",
      name: "2026/2027",
      startDate: new Date("2026-09-01T00:00:00.000Z"),
      endDate: new Date("2027-07-31T00:00:00.000Z"),
      gradingScale: {
        id: "scale-1",
        name: "School grading policy",
        maximumScore: 100,
        isActive: true,
        bands: completeBands,
      },
    });
    transaction.student.findFirst.mockResolvedValue({ id: "student-1" });
    transaction.result.findFirst.mockResolvedValue(null);
    transaction.result.create.mockResolvedValue({ id: 88 });
    logActivity.mockResolvedValue(undefined);
  });

  it("calculates and snapshots the assigned grade when publishing a result", async () => {
    const result = await createAssessmentResult(resultInput);

    expect(result).toEqual({ success: true });
    expect(transaction.result.create).toHaveBeenCalledWith({
      data: {
        score: 82,
        studentId: "student-1",
        academicSessionId: "session-1",
        gradingScaleId: "scale-1",
        gradingBandId: "band-a",
        gradingScaleNameSnapshot: "School grading policy",
        gradingMaximumScoreSnapshot: 100,
        gradeCodeSnapshot: "A1",
        gradeInterpretationSnapshot: "Excellent",
        examId: 7,
      },
    });
    expect(logActivity).toHaveBeenCalledWith(
      transaction,
      { id: "admin-1", role: "ADMIN" },
      expect.objectContaining({
        action: "assessment.result.published",
        category: "RESULTS",
      })
    );
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
  });

  it("uses an assignment due date and stores the result against the assignment", async () => {
    const result = await createAssessmentResult({
      ...resultInput,
      assessmentType: "ASSIGNMENT",
      assessmentId: 9,
    });

    expect(result).toEqual({ success: true });
    expect(transaction.assignment.findUnique).toHaveBeenCalled();
    expect(transaction.result.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        assignmentId: 9,
        academicSessionId: "session-1",
        gradeCodeSnapshot: "A1",
      }),
    });
  });

  it("does not publish when the academic session has no valid active scale", async () => {
    transaction.academicSession.findUnique.mockResolvedValueOnce({
      id: "session-1",
      name: "2026/2027",
      startDate: new Date("2026-09-01T00:00:00.000Z"),
      endDate: new Date("2027-07-31T00:00:00.000Z"),
      gradingScale: null,
    });

    const result = await createAssessmentResult(resultInput);

    expect(result).toEqual({
      success: false,
      error:
        "This academic session has no active grading scale. Assign and activate a valid scale before recording results.",
    });
    expect(transaction.result.create).not.toHaveBeenCalled();
  });

  it("requires the assessment date to fall within the selected session", async () => {
    transaction.academicSession.findUnique.mockResolvedValueOnce({
      id: "session-1",
      name: "Earlier session",
      startDate: new Date("2025-09-01T00:00:00.000Z"),
      endDate: new Date("2026-07-31T00:00:00.000Z"),
      gradingScale: null,
    });

    const result = await createAssessmentResult(resultInput);

    expect(result).toEqual({
      success: false,
      error:
        "The assessment date does not fall within the selected academic session.",
    });
    expect(transaction.result.create).not.toHaveBeenCalled();
  });

  it("checks the WAT assessment date against the unchanged session date", async () => {
    transaction.exam.findUnique.mockResolvedValueOnce({
      id: 7,
      title: "Mathematics",
      startTime: new Date("2026-08-31T23:30:00.000Z"),
      lesson: { classId: 15, teacher: { userId: "teacher-1" } },
    });
    transaction.academicSession.findUnique.mockResolvedValueOnce({
      id: "session-1",
      name: "2026/2027",
      startDate: new Date("2026-09-01T00:00:00.000Z"),
      endDate: new Date("2027-07-31T00:00:00.000Z"),
      gradingScale: {
        id: "scale-1",
        name: "School grading policy",
        maximumScore: 100,
        isActive: true,
        bands: completeBands,
      },
    });

    const result = await createAssessmentResult(resultInput);

    expect(result).toEqual({ success: true });
    expect(transaction.result.create).toHaveBeenCalled();
  });

  it("rejects fractional scores because the existing Result model stores integers", async () => {
    const result = await createAssessmentResult({
      ...resultInput,
      score: 74.5,
    });

    expect(result.success).toBe(false);
    expect(transaction.result.create).not.toHaveBeenCalled();
  });

  it("prevents a teacher from recording a result for another teacher's assessment", async () => {
    accountCheck.mockResolvedValueOnce({ id: "teacher-2", role: "TEACHER" });

    const result = await createAssessmentResult(resultInput);

    expect(result).toEqual({
      success: false,
      error: "You may only record results for your own assessments.",
    });
    expect(transaction.result.create).not.toHaveBeenCalled();
  });

  it("does not create duplicate published results", async () => {
    transaction.result.findFirst.mockResolvedValueOnce({ id: 2 });

    const result = await createAssessmentResult(resultInput);

    expect(result).toEqual({
      success: false,
      error: "A result for this student and assessment already exists.",
    });
    expect(transaction.result.create).not.toHaveBeenCalled();
  });

  it("returns a safe duplicate message when a unique constraint rejects a concurrent submission", async () => {
    prisma.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      })
    );

    const result = await createAssessmentResult(resultInput);

    expect(result).toEqual({
      success: false,
      error: "A result for this student and assessment already exists.",
    });
  });
});
