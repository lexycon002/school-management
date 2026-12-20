"use server";

import { ActivityCategory, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { writeActivityLog } from "@/lib/activityLogService";
import {
  ParentRegistrationReviewSchema,
  TrustedGuardianContactSchema,
} from "@/lib/parentRegistrationSchemas";
import {
  normalizeEmail,
  normalizePhone,
  requireActiveAdministrator,
} from "@/lib/parentRegistrationSecurity";
import { approveParentRegistration } from "@/lib/parentRegistrationWorkflow";
import { buildParentRegistrationDecisionEmail } from "@/lib/email/emailNotificationFactory";
import {
  enqueueEmailNotification,
  processEmailNotificationSafely,
} from "@/lib/email/emailQueueService";

export async function addTrustedGuardianContact(input: unknown) {
  try {
    const administratorId = await requireActiveAdministrator();
    const parsed = TrustedGuardianContactSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Enter valid trusted-contact details." };
    }

    const value =
      parsed.data.type === "EMAIL"
        ? normalizeEmail(parsed.data.value)
        : normalizePhone(parsed.data.value);

    if (
      parsed.data.type === "EMAIL" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ) {
      return { success: false, error: "Enter a valid email address." };
    }
    if (
      parsed.data.type === "PHONE" &&
      !/^\+?[0-9]{7,15}$/.test(value)
    ) {
      return { success: false, error: "Enter a valid phone number." };
    }

    const student = await prisma.student.findUnique({
      where: { admissionNumber: parsed.data.admissionNumber },
      select: { id: true },
    });
    if (!student) {
      return { success: false, error: "No student matched that admission number." };
    }

    await prisma.$transaction(async (transaction) => {
      const contact = await transaction.trustedGuardianContact.create({
        data: {
          studentId: student.id,
          type: parsed.data.type,
          value,
          createdById: administratorId,
        },
      });
      await writeActivityLog(
        transaction,
        { id: administratorId, role: UserRole.ADMIN },
        {
          action: "parent.trusted_contact.added",
          category: ActivityCategory.PARENT_COMMUNICATION,
          description: "Added a trusted parent contact.",
          entityType: "Student",
          entityId: student.id,
          metadata: { contactType: contact.type },
        }
      );
    });

    revalidatePath("/dashboard/admin/parent-registrations");
    return { success: true };
  } catch (error) {
    console.error("Trusted guardian contact update failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      success: false,
      error: "The trusted contact could not be saved. Check whether it already exists.",
    };
  }
}

export async function removeTrustedGuardianContact(input: unknown) {
  try {
    const administratorId = await requireActiveAdministrator();
    if (typeof input !== "string" || input.length < 1 || input.length > 64) {
      return { success: false, error: "Trusted contact identifier is invalid." };
    }

    await prisma.$transaction(async (transaction) => {
      const contact = await transaction.trustedGuardianContact.findUnique({
        where: { id: input },
        select: { studentId: true, type: true },
      });
      if (!contact) {
        throw new Error("Trusted contact not found");
      }

      await transaction.trustedGuardianContact.delete({ where: { id: input } });
      await writeActivityLog(
        transaction,
        { id: administratorId, role: UserRole.ADMIN },
        {
          action: "parent.trusted_contact.removed",
          category: ActivityCategory.PARENT_COMMUNICATION,
          description: "Removed a trusted parent contact.",
          entityType: "Student",
          entityId: contact.studentId,
          metadata: { contactType: contact.type },
        }
      );
    });
    revalidatePath("/dashboard/admin/parent-registrations");
    return { success: true };
  } catch (error) {
    console.error("Trusted guardian contact removal failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { success: false, error: "The trusted contact could not be removed." };
  }
}

export async function reviewParentRegistration(input: unknown) {
  try {
    const administratorId = await requireActiveAdministrator();
    const parsed = ParentRegistrationReviewSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: "Review details are invalid." };
    }

    const emailNotificationId = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "ParentRegistrationRequest"
        WHERE "id" = ${parsed.data.requestId}
        FOR UPDATE
      `;

      const registration = await transaction.parentRegistrationRequest.findUnique({
        where: { id: parsed.data.requestId },
      });

      if (!registration || registration.status !== "PENDING_REVIEW") {
        throw new Error("Registration is no longer awaiting review");
      }

      if (parsed.data.decision === "APPROVE") {
        await approveParentRegistration(
          transaction,
          registration,
          administratorId,
          parsed.data.reviewNote?.trim() || null
        );
      } else {
        await transaction.parentRegistrationRequest.update({
          where: { id: registration.id },
          data: {
            status: "REJECTED",
            passwordHash: null,
            otpHash: null,
            otpExpiresAt: null,
            reviewedAt: new Date(),
            reviewedById: administratorId,
            reviewNote: parsed.data.reviewNote?.trim() || null,
          },
        });
      }

      await writeActivityLog(
        transaction,
        { id: administratorId, role: UserRole.ADMIN },
        {
          action:
            parsed.data.decision === "APPROVE"
              ? "parent.registration.approved"
              : "parent.registration.rejected",
          category: ActivityCategory.PARENT_COMMUNICATION,
          description:
            parsed.data.decision === "APPROVE"
              ? "Approved a parent registration."
              : "Rejected a parent registration.",
          entityType: "ParentRegistrationRequest",
          entityId: registration.id,
          metadata: { decision: parsed.data.decision },
        },
      );

      return enqueueEmailNotification(
        transaction,
        buildParentRegistrationDecisionEmail({
          requestId: registration.id,
          email: registration.email,
          parentName: registration.fullName,
          decision:
            parsed.data.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        })
      );
    });

    await processEmailNotificationSafely(emailNotificationId);
    revalidatePath("/dashboard/admin/parent-registrations");
    return { success: true };
  } catch (error) {
    console.error("Parent registration review failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      success: false,
      error: "The review could not be completed. Check the request and existing account details.",
    };
  }
}
