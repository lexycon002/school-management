import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveAccount, prisma, transaction, queryOrder } = vi.hoisted(() => {
  const queryOrder: string[] = [];
  const transaction = {
    $executeRaw: vi.fn(),
    academicSession: { findFirst: vi.fn() },
    studentPlacementBaselineRun: { findMany: vi.fn() },
    grade: { findMany: vi.fn() },
    class: { findMany: vi.fn() },
  };
  return {
    requireActiveAccount: vi.fn(),
    prisma: { $transaction: vi.fn() },
    transaction,
    queryOrder,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/authorization", () => ({ requireActiveAccount }));
vi.mock("@/lib/prisma", () => ({ default: prisma }));

import { getStudentPlacementBaselinePageData } from "./studentPlacementService";

describe("Student Placement Baseline page data", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryOrder.length = 0;
    requireActiveAccount.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    transaction.$executeRaw.mockImplementation(async () => {
      queryOrder.push("read-only");
    });
    transaction.academicSession.findFirst.mockImplementation(async () => {
      queryOrder.push("active-session");
      return null;
    });
    transaction.studentPlacementBaselineRun.findMany.mockImplementation(
      async () => {
        queryOrder.push("runs");
        return [];
      }
    );
    transaction.grade.findMany.mockImplementation(async () => {
      queryOrder.push("grades");
      return [];
    });
    transaction.class.findMany.mockImplementation(async () => {
      queryOrder.push("classes");
      return [];
    });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
  });

  it("loads an empty management state and selectors in one read-only transaction", async () => {
    const data = await getStudentPlacementBaselinePageData();

    expect(data).toEqual({
      management: { activeSession: null, runs: [] },
      selectors: { grades: [], classes: [] },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
    );
    expect(queryOrder).toEqual([
      "read-only",
      "active-session",
      "runs",
      "grades",
      "classes",
    ]);
  });

  it("keeps existing run summaries and selector data without writing baseline records", async () => {
    transaction.academicSession.findFirst.mockImplementation(async () => {
      queryOrder.push("active-session");
      return {
      id: "session-1",
      name: "2026/2027",
      startDate: new Date("2026-09-01T00:00:00.000Z"),
      endDate: new Date("2027-07-31T00:00:00.000Z"),
      };
    });
    transaction.studentPlacementBaselineRun.findMany.mockImplementation(
      async () => {
        queryOrder.push("runs");
        return [
          {
            id: "run-1",
            academicSessionId: "session-1",
            academicSession: { name: "2026/2027" },
            cutoverDate: new Date("2026-09-01T00:00:00.000Z"),
            creationMethod: "ALL",
            scopeId: null,
            createdBy: { name: "Admin", username: "admin" },
            createdAt: new Date("2026-08-20T12:00:00.000Z"),
            eligibleCount: 12,
            status: "PREPARED",
            failedBatchCount: 0,
            executionLeaseUntil: null,
            updatedAt: new Date("2026-08-20T12:00:00.000Z"),
          },
        ];
      }
    );
    transaction.grade.findMany.mockImplementation(async () => {
      queryOrder.push("grades");
      return [{ id: 3, displayName: "Grade 3", isActive: true }];
    });
    transaction.class.findMany.mockImplementation(async () => {
      queryOrder.push("classes");
      return [
        {
          id: 7,
          name: "3A",
          gradeId: 3,
          isActive: true,
          grade: { isActive: true },
        },
      ];
    });

    const data = await getStudentPlacementBaselinePageData();

    expect(data.management.runs).toMatchObject([
      {
        id: "run-1",
        eligibleCount: 12,
        status: "PREPARED",
        method: "ALL",
      },
    ]);
    expect(data.selectors).toEqual({
      grades: [{ id: 3, name: "Grade 3", isActive: true }],
      classes: [
        {
          id: 7,
          name: "3A",
          gradeId: 3,
          isActive: true,
          gradeIsActive: true,
        },
      ],
    });
    expect(queryOrder).toEqual([
      "read-only",
      "active-session",
      "runs",
      "grades",
      "classes",
    ]);
  });

  it("maps transaction failures to a safe baseline data error", async () => {
    transaction.academicSession.findFirst.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(
        "Transaction API error: Transaction not found.",
        { code: "P2028", clientVersion: "6.15.0" }
      )
    );

    const result = getStudentPlacementBaselinePageData();
    await expect(result).rejects.toMatchObject({
      name: "StudentPlacementDatabaseError",
      code: "DATABASE_ERROR",
      message: "Baseline data could not be loaded. Please retry.",
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("requires an active Admin before opening a database transaction", async () => {
    requireActiveAccount.mockRejectedValueOnce(new Error("unauthorized"));

    await expect(getStudentPlacementBaselinePageData()).rejects.toThrow(
      "unauthorized"
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
