"use server";

import {
  AcademicTermName,
  ActivityCategory,
  Prisma,
  UserRole,
} from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  AccessDeniedError,
  requireActiveAccount,
} from "@/lib/authorization";
import { writeActivityLog } from "@/lib/activityLogService";
import {
  isAcademicDateRangeValid,
  termIsWithinSession,
} from "@/lib/academicConfigurationRules";
import prisma from "@/lib/prisma";

const configurationPath = "/dashboard/admin/academic-configuration";

const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
  .refine((value) => {
    if (Number(value.slice(0, 4)) < 1) {
      return false;
    }

    const parsed = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Enter a valid date.");

const dateRangeFieldsSchema = z.object({
  startDate: dateOnlySchema,
  endDate: dateOnlySchema,
});

const dateRangeSchema = dateRangeFieldsSchema
  .superRefine(({ startDate, endDate }, context) => {
    if (!isAcademicDateRangeValid(startDate, endDate)) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "The end date must be after the start date.",
      });
    }
  });

const sessionFieldsSchema = z.object({
  name: z.string().trim().min(1, "Enter a session name.").max(64),
  startDate: dateOnlySchema,
  endDate: dateOnlySchema,
});

const createSessionSchema = sessionFieldsSchema
  .extend({
    terms: z.object({
      firstTerm: dateRangeSchema,
      secondTerm: dateRangeSchema,
      thirdTerm: dateRangeSchema,
    }).partial().optional(),
  })
  .superRefine((input, context) => {
    if (!isAcademicDateRangeValid(input.startDate, input.endDate)) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "The session end date must be after its start date.",
      });
    }

    for (const [termName, term] of Object.entries(input.terms ?? {})) {
      if (
        term &&
        !termIsWithinSession(
          term.startDate,
          term.endDate,
          input.startDate,
          input.endDate
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["terms", termName],
          message: "Term dates must be valid and fall within the academic session.",
        });
      }
    }
  });

const updateSessionSchema = sessionFieldsSchema
  .extend({ id: z.string().min(1).max(64) })
  .superRefine((input, context) => {
    if (!isAcademicDateRangeValid(input.startDate, input.endDate)) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "The session end date must be after its start date.",
      });
    }
  });

const updateTermSchema = dateRangeFieldsSchema
  .extend({ id: z.string().min(1).max(64) })
  .superRefine(({ startDate, endDate }, context) => {
    if (!isAcademicDateRangeValid(startDate, endDate)) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "The end date must be after the start date.",
      });
    }
  });

const idSchema = z.string().min(1).max(64);
const createTermSchema = z.object({
  sessionId: idSchema,
  name: z.nativeEnum(AcademicTermName),
  startDate: dateOnlySchema,
  endDate: dateOnlySchema,
}).superRefine(({ startDate, endDate }, context) => {
  if (!isAcademicDateRangeValid(startDate, endDate)) {
    context.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "The term end date must be after its start date.",
    });
  }
});

class UserFacingActionError extends Error {}

async function getAdminAccount() {
  try {
    return await requireActiveAccount([UserRole.ADMIN]);
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return null;
    }
    throw error;
  }
}

function toDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function toDateInput(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function getValidationError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Enter valid academic configuration details.";
}

function getSafeActionError(error: unknown): string | null {
  if (error instanceof UserFacingActionError) {
    return error.message;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return "A session or term with these details already exists.";
      case "P2025":
        return "The selected academic record could not be found.";
      case "P2004":
        return "This change violates an academic configuration rule.";
      case "P2034":
        return "The configuration changed at the same time. Refresh and try again.";
      default:
        return "The academic configuration could not be saved.";
    }
  }

  return null;
}

async function lockSession(
  transaction: Prisma.TransactionClient,
  id: string
): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "AcademicSession"
    WHERE "id" = ${id}
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new UserFacingActionError("The selected academic session was not found.");
  }
}

async function lockSessionCatalog(
  transaction: Prisma.TransactionClient
): Promise<void> {
  await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "AcademicSession"
    ORDER BY "id"
    FOR UPDATE
  `;
}

async function assertNoSessionOverlap(
  transaction: Prisma.TransactionClient,
  startDate: Date,
  endDate: Date,
  excludedId?: string
): Promise<void> {
  const overlap = await transaction.academicSession.findFirst({
    where: {
      ...(excludedId ? { id: { not: excludedId } } : {}),
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
    select: { name: true },
  });
  if (overlap) {
    throw new UserFacingActionError(
      `The selected dates overlap academic session ${overlap.name}.`
    );
  }
}

export async function createAcademicSession(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = createSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationError(parsed.error) };
  }

  const data = parsed.data;
  try {
    await prisma.$transaction(async (transaction) => {
      await lockSessionCatalog(transaction);
      await assertNoSessionOverlap(
        transaction,
        toDate(data.startDate),
        toDate(data.endDate)
      );
      const terms = data.terms;
      const createdSession = await transaction.academicSession.create({
        data: {
          name: data.name,
          startDate: toDate(data.startDate),
          endDate: toDate(data.endDate),
          ...(terms
            ? {
                terms: {
                  create: [
                    ...(terms.firstTerm
                      ? [{
                          name: AcademicTermName.FIRST_TERM,
                          startDate: toDate(terms.firstTerm.startDate),
                          endDate: toDate(terms.firstTerm.endDate),
                        }]
                      : []),
                    ...(terms.secondTerm
                      ? [{
                          name: AcademicTermName.SECOND_TERM,
                          startDate: toDate(terms.secondTerm.startDate),
                          endDate: toDate(terms.secondTerm.endDate),
                        }]
                      : []),
                    ...(terms.thirdTerm
                      ? [{
                          name: AcademicTermName.THIRD_TERM,
                          startDate: toDate(terms.thirdTerm.startDate),
                          endDate: toDate(terms.thirdTerm.endDate),
                        }]
                      : []),
                  ],
                },
              }
            : {}),
        },
      });
      await writeActivityLog(transaction, admin, {
        action: "academic.session.created",
        category: ActivityCategory.ACADEMIC,
        description: "Created an academic session.",
        entityType: "AcademicSession",
        entityId: createdSession.id,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidatePath(configurationPath);
    revalidatePath("/dashboard/admin");
    revalidatePath("/dashboard/admin/activity-centre");
    return { success: true };
  } catch (error) {
    const message = getSafeActionError(error);
    if (message) {
      return { success: false, error: message };
    }
    throw error;
  }
}

export async function updateAcademicSession(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = updateSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationError(parsed.error) };
  }

  const data = parsed.data;
  try {
    await prisma.$transaction(async (transaction) => {
      await lockSessionCatalog(transaction);
      await lockSession(transaction, data.id);
      const session = await transaction.academicSession.findUnique({
        where: { id: data.id },
        include: { terms: { select: { startDate: true, endDate: true } } },
      });

      if (!session) {
        throw new UserFacingActionError("The selected academic session was not found.");
      }

      const sessionStart = toDate(data.startDate);
      const sessionEnd = toDate(data.endDate);
      await assertNoSessionOverlap(
        transaction,
        sessionStart,
        sessionEnd,
        data.id
      );
      const containsAllTerms = session.terms.every(
        (term) =>
          toDateInput(term.startDate) >= data.startDate &&
          toDateInput(term.endDate) <= data.endDate
      );
      if (!containsAllTerms) {
        throw new UserFacingActionError(
          "Session dates must include the dates of all its terms."
        );
      }

      await transaction.academicSession.update({
        where: { id: data.id },
        data: {
          name: data.name,
          startDate: sessionStart,
          endDate: sessionEnd,
        },
      });
      await writeActivityLog(transaction, admin, {
        action: "academic.session.updated",
        category: ActivityCategory.ACADEMIC,
        description: "Updated academic session dates or name.",
        entityType: "AcademicSession",
        entityId: data.id,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidatePath(configurationPath);
    revalidatePath("/dashboard/admin");
    revalidatePath("/dashboard/admin/activity-centre");
    return { success: true };
  } catch (error) {
    const message = getSafeActionError(error);
    if (message) {
      return { success: false, error: message };
    }
    throw error;
  }
}

export async function updateAcademicTermDates(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = updateTermSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationError(parsed.error) };
  }

  const data = parsed.data;
  try {
    await prisma.$transaction(async (transaction) => {
      const term = await transaction.academicTerm.findUnique({
        where: { id: data.id },
        select: { id: true, sessionId: true },
      });
      if (!term) {
        throw new UserFacingActionError("The selected academic term was not found.");
      }

      await lockSession(transaction, term.sessionId);
      const session = await transaction.academicSession.findUnique({
        where: { id: term.sessionId },
        select: { startDate: true, endDate: true },
      });
      if (!session) {
        throw new UserFacingActionError("The parent academic session was not found.");
      }

      const startDate = toDate(data.startDate);
      const endDate = toDate(data.endDate);
      if (
        !termIsWithinSession(
          data.startDate,
          data.endDate,
          toDateInput(session.startDate),
          toDateInput(session.endDate)
        )
      ) {
        throw new UserFacingActionError(
          "Term dates must fall within the parent session."
        );
      }

      await transaction.academicTerm.update({
        where: { id: data.id },
        data: { startDate, endDate },
      });
      await writeActivityLog(transaction, admin, {
        action: "academic.term.updated",
        category: ActivityCategory.ACADEMIC,
        description: "Updated academic term dates.",
        entityType: "AcademicTerm",
        entityId: data.id,
      });
    });

    revalidatePath(configurationPath);
    revalidatePath("/dashboard/admin/activity-centre");
    return { success: true };
  } catch (error) {
    const message = getSafeActionError(error);
    if (message) {
      return { success: false, error: message };
    }
    throw error;
  }
}

export async function createAcademicTerm(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = createTermSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationError(parsed.error) };
  }

  const data = parsed.data;
  try {
    await prisma.$transaction(async (transaction) => {
      await lockSession(transaction, data.sessionId);
      const session = await transaction.academicSession.findUnique({
        where: { id: data.sessionId },
        select: { startDate: true, endDate: true },
      });
      if (!session) {
        throw new UserFacingActionError("The selected academic session was not found.");
      }

      if (
        !termIsWithinSession(
          data.startDate,
          data.endDate,
          toDateInput(session.startDate),
          toDateInput(session.endDate)
        )
      ) {
        throw new UserFacingActionError(
          "Term dates must be valid and fall within the parent session."
        );
      }

      const term = await transaction.academicTerm.create({
        data: {
          sessionId: data.sessionId,
          name: data.name,
          startDate: toDate(data.startDate),
          endDate: toDate(data.endDate),
        },
      });
      await writeActivityLog(transaction, admin, {
        action: "academic.term.created",
        category: ActivityCategory.ACADEMIC,
        description: "Created an academic term.",
        entityType: "AcademicTerm",
        entityId: term.id,
        metadata: { term: data.name },
      });
    });

    revalidatePath(configurationPath);
    revalidatePath("/dashboard/admin/activity-centre");
    return { success: true };
  } catch (error) {
    const message = getSafeActionError(error);
    if (message) {
      return { success: false, error: message };
    }
    throw error;
  }
}

export async function activateAcademicSession(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = idSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "The selected session is invalid." };
  }

  try {
    await prisma.$transaction(
      async (transaction) => {
        const lockedSessions = await transaction.$queryRaw<
          Array<{ id: string; isActive: boolean }>
        >`
          SELECT "id", "isActive"
          FROM "AcademicSession"
          WHERE "id" = ${parsed.data} OR "isActive" = true
          ORDER BY "id"
          FOR UPDATE
        `;
        const selected = lockedSessions.find(({ id }) => id === parsed.data);
        if (!selected) {
          throw new UserFacingActionError("The selected academic session was not found.");
        }
        if (selected.isActive) {
          return;
        }

        const selectedTerm = await transaction.academicTerm.findFirst({
          where: { sessionId: selected.id, isActive: true },
          select: { id: true },
        });
        if (selectedTerm) {
          throw new UserFacingActionError(
            "The selected inactive session contains an active term."
          );
        }

        const previousSession = lockedSessions.find(({ isActive }) => isActive);
        if (previousSession) {
          await transaction.academicTerm.updateMany({
            where: { sessionId: previousSession.id, isActive: true },
            data: { isActive: false },
          });
          await transaction.academicSession.update({
            where: { id: previousSession.id },
            data: { isActive: false },
          });
        }

        await transaction.academicSession.update({
          where: { id: selected.id },
          data: { isActive: true },
        });
        await writeActivityLog(transaction, admin, {
          action: "academic.session.activated",
          category: ActivityCategory.ACADEMIC,
          description: "Activated an academic session.",
          entityType: "AcademicSession",
          entityId: selected.id,
          metadata: previousSession ? { replacedSessionId: previousSession.id } : undefined,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    revalidatePath(configurationPath);
    revalidatePath("/dashboard/admin");
    revalidatePath("/dashboard/admin/activity-centre");
    return { success: true };
  } catch (error) {
    const message = getSafeActionError(error);
    if (message) {
      return { success: false, error: message };
    }
    throw error;
  }
}

export async function activateAcademicTerm(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = idSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "The selected term is invalid." };
  }

  try {
    await prisma.$transaction(
      async (transaction) => {
        const term = await transaction.academicTerm.findUnique({
          where: { id: parsed.data },
          select: { id: true, sessionId: true, isActive: true },
        });
        if (!term) {
          throw new UserFacingActionError("The selected academic term was not found.");
        }

        await lockSession(transaction, term.sessionId);
        const session = await transaction.academicSession.findUnique({
          where: { id: term.sessionId },
          select: { isActive: true },
        });
        if (!session?.isActive) {
          throw new UserFacingActionError(
            "Activate the term's academic session before activating the term."
          );
        }
        if (term.isActive) {
          return;
        }

        await transaction.academicTerm.updateMany({
          where: { sessionId: term.sessionId, isActive: true },
          data: { isActive: false },
        });
        await transaction.academicTerm.update({
          where: { id: term.id },
          data: { isActive: true },
        });
        await writeActivityLog(transaction, admin, {
          action: "academic.term.activated",
          category: ActivityCategory.ACADEMIC,
          description: "Activated an academic term.",
          entityType: "AcademicTerm",
          entityId: term.id,
          metadata: { sessionId: term.sessionId },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );

    revalidatePath(configurationPath);
    revalidatePath("/dashboard/admin/activity-centre");
    return { success: true };
  } catch (error) {
    const message = getSafeActionError(error);
    if (message) {
      return { success: false, error: message };
    }
    throw error;
  }
}
