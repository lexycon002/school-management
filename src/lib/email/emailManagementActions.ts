"use server";

import { ActivityCategory, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { requireActiveAccount } from "@/lib/authorization";
import { writeActivityLog } from "@/lib/activityLogService";
import {
  processEmailNotificationSafely,
  retryFailedEmailNotification,
} from "./emailQueueService";

const managementPath = "/dashboard/admin/email-notifications";

export async function retryFailedEmail(id: string): Promise<void> {
  const administrator = await requireActiveAccount([UserRole.ADMIN]);
  if (typeof id !== "string" || id.length < 1 || id.length > 64) {
    throw new Error("Email notification identifier is invalid.");
  }

  try {
    const queued = await prisma.$transaction(async (transaction) => {
      const updated = await retryFailedEmailNotification(transaction, id);
      if (!updated) {
        throw new Error("Email notification is no longer eligible for retry.");
      }
      await writeActivityLog(transaction, administrator, {
        action: "email.notification.retry_requested",
        category: ActivityCategory.SYSTEM,
        description: "Queued an eligible failed email notification for retry.",
        entityType: "EmailNotification",
        entityId: id,
      });
      return true;
    });
    if (queued) {
      await processEmailNotificationSafely(id);
    }
    revalidatePath(managementPath);
  } catch (error) {
    console.error("Email notification retry could not be completed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new Error("Email notification retry could not be completed.");
  }
}

export async function cancelPendingEmail(id: string): Promise<void> {
  const administrator = await requireActiveAccount([UserRole.ADMIN]);
  if (typeof id !== "string" || id.length < 1 || id.length > 64) {
    throw new Error("Email notification identifier is invalid.");
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const updated = await transaction.emailNotification.updateMany({
        where: { id, status: "PENDING" },
        data: {
          status: "CANCELLED",
          nextRetryAt: null,
          isRetryable: false,
        },
      });
      if (updated.count !== 1) {
        throw new Error("Email notification is no longer pending.");
      }
      await writeActivityLog(transaction, administrator, {
        action: "email.notification.cancelled",
        category: ActivityCategory.SYSTEM,
        description: "Cancelled a pending email notification.",
        entityType: "EmailNotification",
        entityId: id,
      });
    });
    revalidatePath(managementPath);
  } catch (error) {
    console.error("Email notification cancellation could not be completed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new Error("Email notification cancellation could not be completed.");
  }
}
