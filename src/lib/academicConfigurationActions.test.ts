import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveAccount, transaction, prismaTransaction } = vi.hoisted(() => ({
  requireActiveAccount: vi.fn(),
  transaction: {
    $queryRaw: vi.fn(),
    academicSession: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    academicTerm: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    user: { findUnique: vi.fn() },
    activityLog: { create: vi.fn() },
  },
  prismaTransaction: vi.fn(),
}));

vi.mock("@/lib/authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requireActiveAccount,
}));
vi.mock("@/lib/prisma", () => ({
  default: { $transaction: prismaTransaction },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  activateAcademicSession,
  createAcademicSession,
  createAcademicTerm,
} from "./academicConfigurationActions";

const sessionInput = {
  name: "2026/2027",
  startDate: "2026-09-01",
  endDate: "2027-06-30",
};

describe("academic configuration actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActiveAccount.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    prismaTransaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
    transaction.$queryRaw.mockResolvedValue([{ id: "session-1" }]);
    transaction.academicSession.findFirst.mockResolvedValue(null);
    transaction.academicSession.findUnique.mockResolvedValue({
      startDate: new Date("2026-09-01T00:00:00.000Z"),
      endDate: new Date("2027-06-30T00:00:00.000Z"),
    });
    transaction.academicSession.create.mockResolvedValue({ id: "session-1" });
    transaction.academicSession.update.mockResolvedValue({ id: "session-1" });
    transaction.academicTerm.findFirst.mockResolvedValue(null);
    transaction.academicTerm.create.mockResolvedValue({ id: "term-1" });
    transaction.user.findUnique.mockResolvedValue({
      id: "admin-1",
      name: "School Admin",
      role: "ADMIN",
      isActive: true,
      applicationStatus: "APPROVED",
    });
    transaction.activityLog.create.mockResolvedValue({});
  });

  it("creates an inactive session without requiring term configuration", async () => {
    const result = await createAcademicSession(sessionInput);

    expect(result).toEqual({ success: true });
    expect(transaction.academicSession.create).toHaveBeenCalledWith({
      data: {
        name: "2026/2027",
        startDate: new Date("2026-09-01T00:00:00.000Z"),
        endDate: new Date("2027-06-30T00:00:00.000Z"),
      },
    });
    expect(transaction.activityLog.create).toHaveBeenCalled();
  });

  it("rejects same-day session ranges and overlapping sessions", async () => {
    const invalid = await createAcademicSession({
      ...sessionInput,
      endDate: sessionInput.startDate,
    });
    expect(invalid).toMatchObject({ success: false });
    expect(prismaTransaction).not.toHaveBeenCalled();

    transaction.academicSession.findFirst.mockResolvedValueOnce({
      name: "2025/2026",
    });
    const overlap = await createAcademicSession(sessionInput);
    expect(overlap).toMatchObject({
      success: false,
      error: "The selected dates overlap academic session 2025/2026.",
    });
    expect(transaction.academicSession.create).not.toHaveBeenCalled();
  });

  it("allows an Admin to add a term later within its parent session", async () => {
    const result = await createAcademicTerm({
      sessionId: "session-1",
      name: "FIRST_TERM",
      startDate: "2026-09-01",
      endDate: "2026-12-15",
    });

    expect(result).toEqual({ success: true });
    expect(transaction.academicTerm.create).toHaveBeenCalledWith({
      data: {
        sessionId: "session-1",
        name: "FIRST_TERM",
        startDate: new Date("2026-09-01T00:00:00.000Z"),
        endDate: new Date("2026-12-15T00:00:00.000Z"),
      },
    });
  });

  it("activates a session only through the dedicated action and records it", async () => {
    transaction.$queryRaw.mockResolvedValueOnce([
      { id: "session-1", isActive: false },
    ]);

    const result = await activateAcademicSession("session-1");

    expect(result).toEqual({ success: true });
    expect(transaction.academicSession.update).toHaveBeenCalledWith({
      where: { id: "session-1" },
      data: { isActive: true },
    });
    expect(transaction.activityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "academic.session.activated",
        entityId: "session-1",
      }),
    });
  });
});
