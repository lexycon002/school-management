import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma } = vi.hoisted(() => ({
  prisma: {
    grade: { findMany: vi.fn() },
    teacher: { findMany: vi.fn() },
  },
}));

vi.mock("./prisma", () => ({ default: prisma }));

import { getClassCreationOptions } from "./academicStructureQueries";

describe("getClassCreationOptions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads supported grade records and active, approved teachers for the inline form", async () => {
    const activeGrade = {
      id: 32,
      level: 1,
      displayName: "JSS 1",
      isActive: true,
    };
    const inactiveGrade = {
      id: 37,
      level: 2,
      displayName: "JSS 2",
      isActive: false,
    };
    const eligibleTeacher = {
      id: "teacher-7",
      surname: "Ade",
      user: { name: "Tola" },
    };
    prisma.grade.findMany.mockResolvedValue([activeGrade, inactiveGrade]);
    prisma.teacher.findMany.mockResolvedValue([eligibleTeacher]);

    await expect(getClassCreationOptions()).resolves.toEqual({
      grades: [activeGrade, inactiveGrade],
      teachers: [{ id: "teacher-7", name: "Tola Ade" }],
    });

    expect(prisma.grade.findMany).toHaveBeenCalledWith({
      where: {
        level: { in: [1, 2, 3, 4, 5, 6] },
      },
      orderBy: { level: "asc" },
      select: { id: true, level: true, displayName: true, isActive: true },
    });
    expect(prisma.teacher.findMany).toHaveBeenCalledWith({
      where: {
        user: {
          is: {
            role: "TEACHER",
            isActive: true,
            applicationStatus: "APPROVED",
          },
        },
      },
      orderBy: [{ surname: "asc" }, { id: "asc" }],
      select: {
        id: true,
        surname: true,
        user: { select: { name: true } },
      },
    });
  });
});
