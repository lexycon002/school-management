import {
  EmailNotificationStatus,
  EmailNotificationType,
  Prisma,
} from "@prisma/client";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { EmailDeliveryError } from "./emailTypes";
import type { EnqueueEmailInput } from "./emailTypes";
import { deliverEmailNotification } from "./emailService";

export const MAX_EMAIL_ATTEMPTS = 5;
export const MAX_WORKER_BATCH_SIZE = 3;

type EmailTransaction = Prisma.TransactionClient;

type ClaimedEmail = {
  id: string;
  recipientEmail: string;
  recipientName: string | null;
  notificationType: EmailNotificationType;
  templateId: string;
  payload: Prisma.JsonValue;
  attemptCount: number;
  relatedEntityId: string | null;
  leaseToken: string;
};

export async function enqueueEmailNotification(
  transaction: EmailTransaction,
  input: EnqueueEmailInput
): Promise<string> {
  const recipientEmail = input.recipientEmail.trim().toLowerCase();
  if (!recipientEmail || !input.subject.trim() || !input.idempotencyKey.trim()) {
    throw new Error("Email notification data is incomplete.");
  }

  await transaction.emailNotification.createMany({
    data: [
      {
        recipientEmail,
        recipientName: input.recipientName?.trim() || null,
        notificationType: input.notificationType,
        subject: input.subject,
        templateId: input.templateId,
        payload: input.payload,
        idempotencyKey: input.idempotencyKey,
        relatedEntityId: input.relatedEntityId ?? null,
      },
    ],
    skipDuplicates: true,
  });

  const existing = await transaction.emailNotification.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: { id: true },
  });
  if (!existing) {
    throw new Error("Email notification could not be saved to the outbox.");
  }
  return existing.id;
}

function retryDelayMilliseconds(attemptCount: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, attemptCount - 1), 30 * 60_000);
}

async function claimEmailNotifications(
  ids: readonly string[] | undefined,
  requestedLimit: number
): Promise<ClaimedEmail[]> {
  const limit = Math.max(1, Math.min(requestedLimit, MAX_WORKER_BATCH_SIZE));
  const leaseToken = randomUUID();
  const onlySelectedIds =
    ids === undefined
      ? Prisma.empty
      : Prisma.sql`AND "id" IN (${Prisma.join(ids)})`;

  return prisma.$transaction(async (transaction) => {
    const now = new Date();
    await transaction.emailNotification.updateMany({
      where: {
        status: EmailNotificationStatus.PROCESSING,
        processingLeaseUntil: { lte: now },
      },
      data: {
        status: EmailNotificationStatus.FAILED,
        processingLeaseUntil: null,
        leaseToken: null,
        nextRetryAt: null,
        lastError:
          "Worker lease expired; provider acceptance is unknown. Review before retrying.",
        isRetryable: true,
      },
    });

    return transaction.$queryRaw<ClaimedEmail[]>(Prisma.sql`
      WITH candidates AS (
        SELECT "id"
        FROM "EmailNotification"
        WHERE (
          (
            "status" = 'PENDING'::"EmailNotificationStatus"
            AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= ${now})
            AND "attemptCount" < ${MAX_EMAIL_ATTEMPTS}
          )
        )
        ${onlySelectedIds}
        ORDER BY "createdAt" ASC, "id" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      UPDATE "EmailNotification" AS notification
      SET
        "status" = 'PROCESSING'::"EmailNotificationStatus",
        "attemptCount" = notification."attemptCount" + 1,
        "lastAttemptedAt" = ${now},
        "processingLeaseUntil" = ${new Date(now.getTime() + 90_000)},
        "leaseToken" = ${leaseToken},
        "nextRetryAt" = NULL
      FROM candidates
      WHERE notification."id" = candidates."id"
      RETURNING
        notification."id",
        notification."recipientEmail",
        notification."recipientName",
        notification."notificationType",
        notification."templateId",
        notification."payload",
        notification."attemptCount",
        notification."relatedEntityId",
        notification."leaseToken"
    `);
  });
}

async function recordFailure(
  notification: ClaimedEmail,
  error: unknown
): Promise<void> {
  const deliveryError =
    error instanceof EmailDeliveryError
      ? error
      : new EmailDeliveryError("Email processing failed unexpectedly.", true, true);
  const shouldRetry =
    deliveryError.retryable &&
    notification.attemptCount < MAX_EMAIL_ATTEMPTS;
  const retryAt = shouldRetry
    ? new Date(Date.now() + retryDelayMilliseconds(notification.attemptCount))
    : null;

  await prisma.emailNotification.updateMany({
    where: {
      id: notification.id,
      status: EmailNotificationStatus.PROCESSING,
      leaseToken: notification.leaseToken,
    },
    data: {
      status: shouldRetry
        ? EmailNotificationStatus.PENDING
        : EmailNotificationStatus.FAILED,
      processingLeaseUntil: null,
      leaseToken: null,
      nextRetryAt: retryAt,
      lastError: deliveryError.message,
      isRetryable: shouldRetry || deliveryError.manualRetryable,
    },
  });
}

async function deliverClaimedEmail(notification: ClaimedEmail): Promise<boolean> {
  try {
    const result = await deliverEmailNotification(notification);
    const acceptedAt = new Date();

    return prisma.$transaction(async (transaction) => {
      const updated = await transaction.emailNotification.updateMany({
        where: {
          id: notification.id,
          status: EmailNotificationStatus.PROCESSING,
          leaseToken: notification.leaseToken,
        },
        data: {
          status: EmailNotificationStatus.ACCEPTED,
          providerMessageId: result.messageId,
          acceptedAt,
          processingLeaseUntil: null,
          leaseToken: null,
          lastError: null,
          nextRetryAt: null,
          isRetryable: false,
        },
      });
      if (updated.count !== 1) {
        return false;
      }

      if (
        notification.notificationType ===
          EmailNotificationType.PARENT_REGISTRATION_OTP &&
        notification.relatedEntityId &&
        result.otpHash
      ) {
        await transaction.parentRegistrationRequest.updateMany({
          where: {
            id: notification.relatedEntityId,
            status: "PENDING_OTP",
            otpHash: result.otpHash,
          },
          data: { otpSentAt: acceptedAt },
        });
      }

      return true;
    });
  } catch (error) {
    try {
      await recordFailure(notification, error);
    } catch (recordError) {
      console.error("Email delivery state could not be saved", {
        errorName:
          recordError instanceof Error ? recordError.name : "UnknownError",
      });
    }
    return false;
  }
}

export async function processEmailNotification(
  id: string
): Promise<boolean> {
  const [notification] = await claimEmailNotifications([id], 1);
  return notification ? deliverClaimedEmail(notification) : false;
}

export async function processPendingEmailNotifications(
  limit = 1
): Promise<{ claimed: number; accepted: number; failedOrDeferred: number }> {
  const safeLimit = Number.isFinite(limit)
    ? Math.max(1, Math.min(Math.floor(limit), MAX_WORKER_BATCH_SIZE))
    : 1;
  let claimed = 0;
  let accepted = 0;

  while (claimed < safeLimit) {
    const [notification] = await claimEmailNotifications(undefined, 1);
    if (!notification) {
      break;
    }

    claimed += 1;
    if (await deliverClaimedEmail(notification)) {
      accepted += 1;
    }
  }

  return {
    claimed,
    accepted,
    failedOrDeferred: claimed - accepted,
  };
}

export async function processEmailNotificationSafely(
  id: string
): Promise<void> {
  try {
    await processEmailNotification(id);
  } catch (error) {
    console.error("Queued email could not be processed immediately", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

export async function retryFailedEmailNotification(
  transaction: EmailTransaction,
  id: string
): Promise<boolean> {
  const result = await transaction.emailNotification.updateMany({
    where: {
      id,
      status: EmailNotificationStatus.FAILED,
      isRetryable: true,
    },
    data: {
      status: EmailNotificationStatus.PENDING,
      attemptCount: 0,
      lastError: null,
      nextRetryAt: null,
      processingLeaseUntil: null,
      leaseToken: null,
      isRetryable: true,
      providerMessageId: null,
      acceptedAt: null,
    },
  });
  return result.count === 1;
}
