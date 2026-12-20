import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  AccessDeniedError,
  adminCheck,
  logActivity,
  prisma,
  transaction,
} = vi.hoisted(() => {
  class AccessDeniedError extends Error {}
  const transaction = {
    $queryRaw: vi.fn(),
    academicSession: { update: vi.fn() },
    assessmentGradingScale: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    assessmentGradeBand: {
      create: vi.fn(),
      delete: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    result: { count: vi.fn() },
  };
  return {
    AccessDeniedError,
    adminCheck: vi.fn(),
    logActivity: vi.fn(),
    prisma: { $transaction: vi.fn() },
    transaction,
  };
});

vi.mock("@/lib/prisma", () => ({ default: prisma }));
vi.mock("@/lib/authorization", () => ({
  AccessDeniedError,
  requireActiveAccount: adminCheck,
}));
vi.mock("@/lib/activityLogService", () => ({
  writeActivityLog: logActivity,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  assignGradingScaleToSession,
  createAssessmentGradeBand,
  createAssessmentGradingScale,
  deleteAssessmentGradeBand,
  setAssessmentGradingScaleActive,
  updateAssessmentGradeBand,
  updateAssessmentGradingScale,
} from "./assessmentGradingActions";

const completeBands = [
  { id: "band-f", minimumScore: 0, maximumScore: 39, code: "F9", interpretation: "Fail" },
  { id: "band-c", minimumScore: 40, maximumScore: 74, code: "C4", interpretation: "Credit" },
  { id: "band-a", minimumScore: 75, maximumScore: 100, code: "A1", interpretation: "Excellent" },
];

describe("assessment grading actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminCheck.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
    transaction.$queryRaw.mockResolvedValue([{ id: "scale-1" }]);
    transaction.assessmentGradingScale.create.mockResolvedValue({
      id: "scale-1",
    });
    transaction.assessmentGradingScale.findUnique.mockResolvedValue({
      maximumScore: 100,
      isActive: false,
    });
    transaction.assessmentGradingScale.update.mockResolvedValue({ id: "scale-1" });
    transaction.assessmentGradeBand.findMany.mockResolvedValue(completeBands);
    transaction.assessmentGradeBand.findUnique.mockResolvedValue({
      id: "band-c",
      gradingScaleId: "scale-1",
    });
    transaction.assessmentGradeBand.create.mockResolvedValue({ id: "new-band" });
    transaction.assessmentGradeBand.update.mockResolvedValue({ id: "band-c" });
    transaction.assessmentGradeBand.delete.mockResolvedValue({ id: "band-c" });
    transaction.result.count.mockResolvedValue(0);
    transaction.academicSession.update.mockResolvedValue({ id: "session-1" });
    logActivity.mockResolvedValue(undefined);
  });

  it("creates an inactive scale and records the Admin activity", async () => {
    const result = await createAssessmentGradingScale({
      name: "School grading policy",
      maximumScore: 100,
    });

    expect(result).toEqual({ success: true, gradingScaleId: "scale-1" });
    expect(transaction.assessmentGradingScale.create).toHaveBeenCalledWith({
      data: { name: "School grading policy", maximumScore: 100 },
    });
    expect(logActivity).toHaveBeenCalledWith(
      transaction,
      { id: "admin-1", role: "ADMIN" },
      expect.objectContaining({
        action: "assessment.grading-scale.created",
        entityType: "AssessmentGradingScale",
      })
    );
  });

  it("rejects unauthorized grading configuration changes", async () => {
    adminCheck.mockRejectedValueOnce(new AccessDeniedError());

    const result = await createAssessmentGradingScale({
      name: "Unauthorized",
      maximumScore: 100,
    });

    expect(result).toEqual({ success: false, error: "Not authorized." });
    expect(transaction.assessmentGradingScale.create).not.toHaveBeenCalled();
  });

  it("rejects an overlapping band before writing it", async () => {
    transaction.assessmentGradingScale.findUnique.mockResolvedValueOnce({
      maximumScore: 100,
      isActive: false,
    });

    const result = await createAssessmentGradeBand({
      gradingScaleId: "scale-1",
      minimumScore: 74,
      maximumScore: 80,
      code: "B",
      interpretation: "Good",
    });

    expect(result).toEqual({
      success: false,
      error: "Grade-band score ranges must not overlap.",
    });
    expect(transaction.assessmentGradeBand.create).not.toHaveBeenCalled();
  });

  it("rejects duplicate grade codes within the scale", async () => {
    const result = await createAssessmentGradeBand({
      gradingScaleId: "scale-1",
      minimumScore: 101,
      maximumScore: 110,
      code: "a1",
      interpretation: "Excellent",
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Grade codes must be unique within a grading scale.");
    expect(transaction.assessmentGradeBand.create).not.toHaveBeenCalled();
  });

  it("requires complete, gap-free coverage before activation", async () => {
    transaction.assessmentGradeBand.findMany.mockResolvedValueOnce([
      completeBands[0],
      completeBands[2],
    ]);

    const result = await setAssessmentGradingScaleActive({
      id: "scale-1",
      isActive: true,
    });

    expect(result).toEqual({
      success: false,
      error: "The active scale has a gap between grade bands.",
    });
    expect(transaction.assessmentGradingScale.update).not.toHaveBeenCalled();
  });

  it("supports editing unused bands but locks bands referenced by published results", async () => {
    transaction.assessmentGradingScale.findUnique.mockResolvedValueOnce({
      maximumScore: 100,
      isActive: false,
    });
    const changed = await updateAssessmentGradeBand({
      id: "band-c",
      gradingScaleId: "scale-1",
      minimumScore: 41,
      maximumScore: 74,
      code: "C4",
      interpretation: "Credit",
    });
    expect(changed.success).toBe(true);

    transaction.result.count.mockResolvedValueOnce(1);
    const locked = await updateAssessmentGradeBand({
      id: "band-c",
      gradingScaleId: "scale-1",
      minimumScore: 41,
      maximumScore: 74,
      code: "C4",
      interpretation: "Credit",
    });
    expect(locked).toEqual({
      success: false,
      error:
        "This grade band is used by published results and cannot be changed. Create a new grading scale for a revised policy.",
    });
  });

  it("locks a scoring maximum once published results use the scale", async () => {
    transaction.result.count.mockResolvedValueOnce(1);

    const result = await updateAssessmentGradingScale({
      id: "scale-1",
      name: "Revised policy",
      maximumScore: 90,
    });

    expect(result).toEqual({
      success: false,
      error:
        "The scoring maximum is locked because published results use this scale. Create a new grading scale to change it.",
    });
    expect(transaction.assessmentGradingScale.update).not.toHaveBeenCalled();
  });

  it("prevents deleting a band referenced by a published result", async () => {
    transaction.result.count.mockResolvedValueOnce(2);

    const result = await deleteAssessmentGradeBand("band-c");

    expect(result).toEqual({
      success: false,
      error: "This grade band is used by published results and cannot be deleted.",
    });
    expect(transaction.assessmentGradeBand.delete).not.toHaveBeenCalled();
  });

  it("assigns only a valid active scale to an academic session", async () => {
    transaction.assessmentGradingScale.findUnique.mockResolvedValueOnce({
      maximumScore: 100,
      isActive: true,
    });

    const result = await assignGradingScaleToSession({
      sessionId: "session-1",
      gradingScaleId: "scale-1",
    });

    expect(result).toEqual({ success: true });
    expect(transaction.academicSession.update).toHaveBeenCalledWith({
      where: { id: "session-1" },
      data: { gradingScaleId: "scale-1" },
    });
    expect(logActivity).toHaveBeenCalledWith(
      transaction,
      { id: "admin-1", role: "ADMIN" },
      expect.objectContaining({
        action: "academic.session.grading-scale.assigned",
      })
    );
  });
});
