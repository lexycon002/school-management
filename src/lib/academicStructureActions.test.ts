import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  adminCheck,
  logActivity,
  prisma,
  runAuditedOperation,
  transaction,
} = vi.hoisted(() => {
  const transaction = {
    grade: {
      count: vi.fn(),
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    class: {
      count: vi.fn(),
      create: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    student: { count: vi.fn() },
    teacher: { findFirst: vi.fn() },
  };
  return {
    adminCheck: vi.fn(),
    logActivity: vi.fn(),
    prisma: { $transaction: vi.fn() },
    runAuditedOperation: vi.fn(),
    transaction,
  };
});

vi.mock("./prisma", () => ({ default: prisma }));
vi.mock("./authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requireActiveAccount: adminCheck,
  requireTeacherLessonAssignment: vi.fn(),
}));
vi.mock("./activityLogService", () => ({
  runAuditedOperation,
  writeActivityLog: logActivity,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn() } }));

import {
  createClass,
  createGrade,
  setGradeActive,
  updateClass,
} from "./actions";

const canonicalGrades = [
  { level: 1, displayName: "JSS1" },
  { level: 2, displayName: "JSS2" },
  { level: 3, displayName: "JSS3" },
  { level: 4, displayName: "SS1" },
  { level: 5, displayName: "SS2" },
  { level: 6, displayName: "SS3" },
];

describe("academic structure actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminCheck.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
    runAuditedOperation.mockImplementation(
      async (
        _tx: typeof transaction,
        _actor: unknown,
        operation: () => Promise<unknown>,
        eventForResult: (result: unknown) => unknown
      ) => {
        const result = await operation();
        eventForResult(result);
        return result;
      }
    );
    logActivity.mockResolvedValue(undefined);
    transaction.grade.findMany.mockResolvedValue([]);
    transaction.grade.findUnique.mockResolvedValue(null);
    transaction.grade.create.mockImplementation(
      async ({ data }: { data: { level: number; displayName: string } }) => ({
        id: data.level + 20,
        ...data,
      })
    );
    transaction.grade.update.mockImplementation(
      async ({ where, data }: { where: { id: number }; data: object }) => ({
        id: where.id,
        ...data,
      })
    );
    transaction.class.findFirst.mockResolvedValue(null);
    transaction.class.findUnique.mockResolvedValue({ id: 11 });
    transaction.class.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        id: 11,
        ...data,
      })
    );
    transaction.class.update.mockResolvedValue({ id: 11 });
    transaction.class.count.mockResolvedValue(0);
    transaction.student.count.mockResolvedValue(0);
    transaction.teacher.findFirst.mockResolvedValue({ id: "teacher-1" });
  });

  it("creates each of the six grade levels without hardcoded database IDs", async () => {
    for (const grade of canonicalGrades) {
      const result = await createGrade({ level: grade.level });
      expect(result.success).toBe(true);
    }

    expect(transaction.grade.create).toHaveBeenCalledTimes(6);
    for (const grade of canonicalGrades) {
      expect(transaction.grade.create).toHaveBeenCalledWith({
        data: grade,
      });
    }
  });

  it("rejects a duplicate grade level on the server", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce({ id: 21 });

    const result = await createGrade({ level: 1 });

    expect(result).toEqual({
      success: false,
      error: "This grade level is already configured.",
    });
    expect(transaction.grade.create).not.toHaveBeenCalled();
  });

  it("activates and deactivates grades through the existing guarded action", async () => {
    transaction.grade.findUnique.mockResolvedValue({
      id: 21,
      isActive: true,
      level: 1,
    });

    const deactivated = await setGradeActive({ id: 21, isActive: false });

    expect(deactivated.success).toBe(true);
    expect(transaction.grade.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: { isActive: false },
    });

    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 22,
      isActive: false,
      level: 2,
    });
    const activated = await setGradeActive({ id: 22, isActive: true });

    expect(activated.success).toBe(true);
    expect(transaction.grade.update).toHaveBeenLastCalledWith({
      where: { id: 22 },
      data: { isActive: true },
    });
  });

  it("prevents deactivation while classes or students reference the grade", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 21,
      isActive: true,
      level: 1,
    });
    transaction.class.count.mockResolvedValueOnce(2);
    transaction.student.count.mockResolvedValueOnce(1);

    const result = await setGradeActive({ id: 21, isActive: false });

    expect(result).toEqual({
      success: false,
      error:
        "Cannot deactivate this grade while 2 class arm(s) and 1 student(s) reference it. Keep the grade active to preserve registration and assignment integrity.",
    });
    expect(transaction.grade.update).not.toHaveBeenCalled();
  });

  it("creates a class arm only for an active grade and eligible supervisor", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 21,
      isActive: true,
      level: 1,
    });

    const result = await createClass({
      name: "JSS1A",
      capacity: 35,
      gradeId: 21,
      supervisorId: "teacher-1",
    });

    expect(result.success).toBe(true);
    expect(transaction.grade.findUnique).toHaveBeenCalledWith({
      where: { id: 21 },
      select: { isActive: true, level: true },
    });
    expect(transaction.teacher.findFirst).toHaveBeenCalledWith({
      where: {
        id: "teacher-1",
        user: {
          is: {
            role: "TEACHER",
            isActive: true,
            applicationStatus: "APPROVED",
          },
        },
      },
      select: { id: true },
    });
    expect(transaction.class.create).toHaveBeenCalled();
  });

  it("allows multiple class arms under one grade and supports SS3", async () => {
    transaction.grade.findUnique.mockImplementation(
      async ({ where }: { where: { id: number } }) => ({
        id: where.id,
        isActive: true,
        level: where.id === 26 ? 6 : 1,
      })
    );

    const firstArm = await createClass({
      name: "JSS1A",
      capacity: 35,
      gradeId: 21,
    });
    const secondArm = await createClass({
      name: "JSS1B",
      capacity: 35,
      gradeId: 21,
    });
    const seniorArm = await createClass({
      name: "SS3A",
      capacity: 30,
      gradeId: 26,
    });

    expect(firstArm.success).toBe(true);
    expect(secondArm.success).toBe(true);
    expect(seniorArm.success).toBe(true);
    expect(transaction.class.create).toHaveBeenNthCalledWith(1, {
      data: {
        name: "JSS1A",
        capacity: 35,
        gradeId: 21,
        supervisorId: null,
      },
    });
    expect(transaction.class.create).toHaveBeenNthCalledWith(2, {
      data: {
        name: "JSS1B",
        capacity: 35,
        gradeId: 21,
        supervisorId: null,
      },
    });
    expect(transaction.class.create).toHaveBeenNthCalledWith(3, {
      data: {
        name: "SS3A",
        capacity: 30,
        gradeId: 26,
        supervisorId: null,
      },
    });
  });

  it("rejects class creation for an inactive grade", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 21,
      isActive: false,
      level: 1,
    });

    const result = await createClass({
      name: "JSS1A",
      capacity: 35,
      gradeId: 21,
    });

    expect(result).toEqual({
      success: false,
      error: "Classes must belong to an active grade.",
    });
    expect(transaction.class.create).not.toHaveBeenCalled();
  });

  it("rejects class creation for a grade outside the six supported levels", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 21,
      isActive: true,
      level: 7,
    });

    const result = await createClass({
      name: "Grade7A",
      capacity: 35,
      gradeId: 21,
    });

    expect(result).toEqual({
      success: false,
      error: "Classes must belong to one of the six supported grade levels.",
    });
    expect(transaction.class.create).not.toHaveBeenCalled();
  });

  it("rejects a class assignment to a grade that does not exist", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce(null);

    const result = await createClass({
      name: "JSS1A",
      capacity: 35,
      gradeId: 99,
    });

    expect(result).toEqual({
      success: false,
      error: "Select an existing grade.",
    });
    expect(transaction.class.create).not.toHaveBeenCalled();
  });

  it("rejects case-insensitive duplicate class names within the grade", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 21,
      isActive: true,
      level: 1,
    });
    transaction.class.findFirst.mockResolvedValueOnce({ id: 12 });

    const result = await createClass({
      name: "jss1a",
      capacity: 35,
      gradeId: 21,
    });

    expect(result).toEqual({
      success: false,
      error: "A class with this name already exists in the selected grade.",
    });
    expect(transaction.class.create).not.toHaveBeenCalled();
  });

  it("rejects an ineligible class supervisor", async () => {
    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 21,
      isActive: true,
      level: 1,
    });
    transaction.teacher.findFirst.mockResolvedValueOnce(null);

    const result = await createClass({
      name: "JSS1A",
      capacity: 35,
      gradeId: 21,
      supervisorId: "inactive-teacher",
    });

    expect(result).toEqual({
      success: false,
      error: "Select an active, approved teacher as supervisor.",
    });
    expect(transaction.class.create).not.toHaveBeenCalled();
  });

  it("requires an active grade when updating an existing class", async () => {
    transaction.class.findUnique.mockResolvedValueOnce({ id: 11 });
    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 21,
      isActive: false,
      level: 1,
    });

    const result = await updateClass({
      id: 11,
      name: "JSS1A",
      capacity: 35,
      gradeId: 21,
    });

    expect(result).toEqual({
      success: false,
      error: "Classes must belong to an active grade.",
    });
    expect(transaction.class.update).not.toHaveBeenCalled();
  });
});
