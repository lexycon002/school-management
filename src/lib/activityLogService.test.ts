import {
  ActivityCategory,
  ApplicationStatus,
  UserRole,
} from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  runAuditedOperation,
  writeActivityLog,
} from "./activityLogService";

const actor = { id: "admin-1", role: UserRole.ADMIN };

function createTransaction(): Prisma.TransactionClient {
  return {
    user: {
      findUnique: vi.fn().mockResolvedValue({
        id: actor.id,
        name: "School Admin",
        role: actor.role,
        isActive: true,
        applicationStatus: ApplicationStatus.APPROVED,
      }),
    },
    activityLog: {
      create: vi.fn().mockResolvedValue(undefined),
    },
  } as unknown as Prisma.TransactionClient;
}

describe("activity log service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the authenticated database actor and stores a safe event", async () => {
    const transaction = createTransaction();

    await writeActivityLog(transaction, actor, {
      action: "academic.session.created",
      category: ActivityCategory.ACADEMIC,
      description: "Created an academic session.",
      entityType: "AcademicSession",
      entityId: "session-1",
      metadata: { sessionCount: 1 },
    });

    expect(transaction.user.findUnique).toHaveBeenCalledWith({
      where: { id: actor.id },
      select: {
        id: true,
        name: true,
        role: true,
        isActive: true,
        applicationStatus: true,
      },
    });
    expect(transaction.activityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: actor.id,
        actorName: "School Admin",
        actorRole: UserRole.ADMIN,
        action: "academic.session.created",
        category: ActivityCategory.ACADEMIC,
      }),
    });
  });

  it("does not log a failed business operation as successful", async () => {
    const transaction = createTransaction();
    const operation = vi.fn().mockRejectedValue(new Error("write failed"));

    await expect(
      runAuditedOperation(
        transaction,
        actor,
        operation,
        () => ({
          action: "academic.session.created",
          category: ActivityCategory.ACADEMIC,
          description: "Created an academic session.",
        })
      )
    ).rejects.toThrow("write failed");

    expect(transaction.activityLog.create).not.toHaveBeenCalled();
  });

  it("rejects sensitive activity metadata", async () => {
    const transaction = createTransaction();

    await expect(
      writeActivityLog(transaction, actor, {
        action: "academic.session.created",
        category: ActivityCategory.ACADEMIC,
        description: "Created an academic session.",
        metadata: { emailAddress: "private@example.test" },
      })
    ).rejects.toThrow("Sensitive activity metadata key is not allowed");
    expect(transaction.user.findUnique).not.toHaveBeenCalled();
  });
});
