import { beforeEach, describe, expect, it, vi } from "vitest";
import { EmailDeliveryError } from "./emailTypes";

const { prisma, transaction, deliverEmailNotification } = vi.hoisted(() => {
  const transaction = {
    emailNotification: {
      createMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
  };
  const prisma = {
    $transaction: vi.fn(),
    emailNotification: { updateMany: vi.fn() },
  };
  return {
    prisma,
    transaction,
    deliverEmailNotification: vi.fn(),
  };
});

vi.mock("@/lib/prisma", () => ({ default: prisma }));
vi.mock("./emailService", () => ({ deliverEmailNotification }));

import {
  enqueueEmailNotification,
  processEmailNotification,
  processEmailNotificationSafely,
  processPendingEmailNotifications,
} from "./emailQueueService";

const queuedEmail = {
  id: "email-1",
  recipientEmail: "student@example.test",
  recipientName: "Student",
  notificationType: "STUDENT_APPLICATION_RECEIVED",
  templateId: "student-application-received",
  payload: { studentName: "Student" },
  attemptCount: 1,
  relatedEntityId: "student-1",
  leaseToken: "claim-token",
};

describe("email outbox processing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transaction.emailNotification.createMany.mockResolvedValue({ count: 1 });
    transaction.emailNotification.findUnique.mockResolvedValue({ id: "email-1" });
    transaction.emailNotification.updateMany.mockResolvedValue({ count: 1 });
    transaction.$queryRaw.mockResolvedValue([queuedEmail]);
    prisma.emailNotification.updateMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
    deliverEmailNotification.mockResolvedValue({ messageId: "brevo-id" });
  });

  it("uses a unique idempotency key and reuses an existing outbox row", async () => {
    transaction.emailNotification.createMany.mockResolvedValueOnce({ count: 0 });

    const id = await enqueueEmailNotification(transaction as never, {
      recipientEmail: "Student@Example.Test",
      recipientName: "Student",
      notificationType: "STUDENT_APPLICATION_RECEIVED",
      subject: "Application received",
      templateId: "student-application-received",
      payload: { studentName: "Student" },
      idempotencyKey: "student-application-received:student-1",
      relatedEntityId: "student-1",
    });

    expect(id).toBe("email-1");
    expect(transaction.emailNotification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true })
    );
    expect(transaction.emailNotification.findUnique).toHaveBeenCalledWith({
      where: { idempotencyKey: "student-application-received:student-1" },
      select: { id: true },
    });
  });

  it("records invalid recipient addresses as failed without making them sendable", async () => {
    const id = await enqueueEmailNotification(transaction as never, {
      recipientEmail: "not-an-email",
      recipientName: "Student",
      notificationType: "STUDENT_APPLICATION_RECEIVED",
      subject: "Application received",
      templateId: "student-application-received",
      payload: { studentName: "Student" },
      idempotencyKey: "student-application-received:invalid-recipient",
      relatedEntityId: "student-1",
    });

    expect(id).toBe("email-1");
    expect(transaction.emailNotification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            status: "FAILED",
            isRetryable: false,
            lastError: expect.stringContaining("was not sent"),
          }),
        ],
      })
    );
    expect(transaction.$queryRaw).not.toHaveBeenCalled();
    expect(deliverEmailNotification).not.toHaveBeenCalled();
  });

  it("marks a Brevo-accepted message accepted and never calls it delivered", async () => {
    const accepted = await processEmailNotification("email-1");

    expect(accepted).toBe(true);
    expect(transaction.emailNotification.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "ACCEPTED",
          providerMessageId: "brevo-id",
          acceptedAt: expect.any(Date),
        }),
      })
    );
  });

  it("schedules transient failures with bounded exponential retry state", async () => {
    deliverEmailNotification.mockRejectedValueOnce(
      new EmailDeliveryError("Connection failed before submission.", true, true)
    );

    const accepted = await processEmailNotification("email-1");

    expect(accepted).toBe(false);
    expect(prisma.emailNotification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "email-1",
          status: "PROCESSING",
          leaseToken: "claim-token",
        },
        data: expect.objectContaining({
          status: "PENDING",
          nextRetryAt: expect.any(Date),
          lastError: "Connection failed before submission.",
          isRetryable: true,
        }),
      })
    );
  });

  it("keeps ambiguous Brevo outcomes in manual review instead of automatically resending", async () => {
    deliverEmailNotification.mockRejectedValueOnce(
      new EmailDeliveryError(
        "The Brevo request outcome is unknown. Manual review is required before retrying.",
        false,
        true
      )
    );

    const accepted = await processEmailNotification("email-1");

    expect(accepted).toBe(false);
    expect(deliverEmailNotification).toHaveBeenCalledTimes(1);
    expect(prisma.emailNotification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "email-1",
          status: "PROCESSING",
          leaseToken: "claim-token",
        },
        data: expect.objectContaining({
          status: "FAILED",
          nextRetryAt: null,
          lastError: expect.stringContaining("Manual review is required"),
          isRetryable: true,
        }),
      })
    );
  });

  it("requires manual review instead of automatic resend when acceptance cannot be recorded", async () => {
    let transactionCalls = 0;
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) => {
        transactionCalls += 1;
        if (transactionCalls === 2) {
          throw new Error("outbox update unavailable");
        }
        return callback(transaction);
      }
    );

    const accepted = await processEmailNotification("email-1");

    expect(accepted).toBe(false);
    expect(deliverEmailNotification).toHaveBeenCalledTimes(1);
    expect(prisma.emailNotification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "email-1",
          status: "PROCESSING",
          leaseToken: "claim-token",
        },
        data: expect.objectContaining({
          status: "FAILED",
          nextRetryAt: null,
          lastError: expect.stringContaining("Brevo accepted the email"),
          isRetryable: true,
        }),
      })
    );
  });

  it("uses PostgreSQL skip-locked claims so concurrent workers do not process one row twice", async () => {
    let alreadyClaimed = false;
    transaction.$queryRaw.mockImplementation(async (query: { sql: string }) => {
      expect(query.sql).toContain("FOR UPDATE SKIP LOCKED");
      if (alreadyClaimed) {
        return [];
      }
      alreadyClaimed = true;
      return [queuedEmail];
    });

    const [first, second] = await Promise.all([
      processPendingEmailNotifications(1),
      processPendingEmailNotifications(1),
    ]);

    expect(first.claimed + second.claimed).toBe(1);
    expect(deliverEmailNotification).toHaveBeenCalledTimes(1);
  });

  it("fails expired worker leases for Admin review instead of automatically resending uncertain deliveries", async () => {
    transaction.$queryRaw.mockResolvedValueOnce([]);

    await processPendingEmailNotifications(1);

    expect(transaction.emailNotification.updateMany).toHaveBeenCalledWith({
      where: {
        status: "PROCESSING",
        processingLeaseUntil: { lte: expect.any(Date) },
      },
      data: expect.objectContaining({
        status: "FAILED",
        processingLeaseUntil: null,
        leaseToken: null,
        lastError:
          "Worker lease expired; provider acceptance is unknown. Review before retrying.",
        isRetryable: true,
      }),
    });
    expect(transaction.$queryRaw.mock.calls[0][0].sql).not.toContain(
      '"processingLeaseUntil" <='
    );
    expect(deliverEmailNotification).not.toHaveBeenCalled();
  });

  it("claims each job only when ready to deliver it so serial work cannot outlive later jobs' leases", async () => {
    transaction.$queryRaw
      .mockResolvedValueOnce([queuedEmail])
      .mockResolvedValueOnce([{ ...queuedEmail, id: "email-2" }])
      .mockResolvedValueOnce([]);

    const result = await processPendingEmailNotifications(2);

    expect(result).toEqual({ claimed: 2, accepted: 2, failedOrDeferred: 0 });
    expect(transaction.$queryRaw).toHaveBeenCalledTimes(2);
    expect(deliverEmailNotification).toHaveBeenCalledTimes(2);
  });

  it("keeps a business operation independent from queue-worker database failures", async () => {
    prisma.$transaction.mockRejectedValueOnce(new Error("database unavailable"));

    await expect(
      processEmailNotificationSafely("email-1")
    ).resolves.toBeUndefined();
  });
});
