"use server";

import {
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
  normalizeGradeCode,
  validateGradingBands,
  type AssessmentGradeBandInput,
} from "@/lib/assessmentGradingRules";
import prisma from "@/lib/prisma";

const gradingPath = "/dashboard/admin/assessment-grading";
const academicConfigurationPath = "/dashboard/admin/academic-configuration";

const numericInputSchema = z.preprocess(
  (value) => (value === null || value === "" ? undefined : value),
  z.coerce.number().finite()
);

const scaleInputSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().trim().min(1, "Enter a grading scale name.").max(100),
  maximumScore: numericInputSchema.pipe(z.number().int().min(1).max(99999)),
});

const bandInputSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  gradingScaleId: z.string().min(1).max(64),
  minimumScore: numericInputSchema.pipe(z.number().min(0).max(99999.999)),
  maximumScore: numericInputSchema.pipe(z.number().min(0).max(99999.999)),
  code: z.string().trim().min(1, "Enter a grade code.").max(24),
  interpretation: z.string().trim().min(1, "Choose an interpretation.").max(120),
});

const scaleUpdateSchema = scaleInputSchema.extend({
  id: z.string().min(1).max(64),
});
const bandUpdateSchema = bandInputSchema.extend({
  id: z.string().min(1).max(64),
});
const scaleIdSchema = z.string().min(1).max(64);
const assignmentSchema = z.object({
  sessionId: z.string().min(1).max(64),
  gradingScaleId: z.union([z.string().min(1).max(64), z.literal("")]),
});

class UserFacingGradingError extends Error {}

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

function getValidationMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Enter valid grading configuration details.";
}

function getSafeError(error: unknown): string {
  if (error instanceof UserFacingGradingError) {
    return error.message;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return "A grading scale name or grade code already exists.";
      case "P2025":
        return "The selected grading record could not be found.";
      case "P2004":
        return "This change violates a grading configuration rule.";
      case "P2034":
        return "Grading configuration changed concurrently. Refresh and retry.";
      default:
        break;
    }
  }

  console.error("Assessment grading configuration failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return "The grading configuration could not be saved. Please try again.";
}

async function lockScale(
  transaction: Prisma.TransactionClient,
  id: string
): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "AssessmentGradingScale"
    WHERE "id" = ${id}
    FOR UPDATE
  `;
  if (rows.length === 0) {
    throw new UserFacingGradingError("The selected grading scale was not found.");
  }
}

function toRuleBands(
  bands: Array<{
    id: string;
    minimumScore: Prisma.Decimal;
    maximumScore: Prisma.Decimal;
    code: string;
    interpretation: string;
  }>
): AssessmentGradeBandInput[] {
  return bands.map((band) => ({
    id: band.id,
    minimumScore: Number(band.minimumScore),
    maximumScore: Number(band.maximumScore),
    code: band.code,
    interpretation: band.interpretation,
  }));
}

async function getScaleBands(
  transaction: Prisma.TransactionClient,
  gradingScaleId: string
) {
  return transaction.assessmentGradeBand.findMany({
    where: { gradingScaleId },
    orderBy: [{ minimumScore: "asc" }, { code: "asc" }],
  });
}

function assertBandsValid(
  bands: AssessmentGradeBandInput[],
  maximumScore: number,
  requireCoverage: boolean
): AssessmentGradeBandInput[] {
  const validation = validateGradingBands(
    bands,
    maximumScore,
    requireCoverage
  );
  if (!validation.valid) {
    throw new UserFacingGradingError(validation.error ?? "The grading bands are invalid.");
  }
  return validation.sortedBands;
}

async function recordChange(
  transaction: Prisma.TransactionClient,
  admin: { id: string; role: UserRole },
  action: string,
  description: string,
  entityType: string,
  entityId: string,
  metadata?: Prisma.InputJsonObject
): Promise<void> {
  await writeActivityLog(transaction, admin, {
    action,
    category: ActivityCategory.ACADEMIC,
    description,
    entityType,
    entityId,
    metadata,
  });
}

function revalidateGradingPages(): void {
  revalidatePath(gradingPath);
  revalidatePath(academicConfigurationPath);
  revalidatePath("/dashboard/list/results");
  revalidatePath("/dashboard/admin/activity-centre");
}

export async function createAssessmentGradingScale(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = scaleInputSchema.omit({ id: true }).safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationMessage(parsed.error) };
  }

  try {
    const scale = await prisma.$transaction(async (transaction) => {
      const created = await transaction.assessmentGradingScale.create({
        data: {
          name: parsed.data.name,
          maximumScore: parsed.data.maximumScore,
        },
      });
      await recordChange(
        transaction,
        admin,
        "assessment.grading-scale.created",
        "Created an assessment grading scale.",
        "AssessmentGradingScale",
        created.id,
        { maximumScore: parsed.data.maximumScore }
      );
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidateGradingPages();
    return { success: true, gradingScaleId: scale.id };
  } catch (error) {
    return { success: false, error: getSafeError(error) };
  }
}

export async function updateAssessmentGradingScale(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = scaleUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationMessage(parsed.error) };
  }

  try {
    await prisma.$transaction(async (transaction) => {
      await lockScale(transaction, parsed.data.id);
      const scale = await transaction.assessmentGradingScale.findUnique({
        where: { id: parsed.data.id },
        select: { isActive: true, maximumScore: true },
      });
      if (!scale) {
        throw new UserFacingGradingError("The selected grading scale was not found.");
      }

      if (Number(scale.maximumScore) !== parsed.data.maximumScore) {
        const publishedResultCount = await transaction.result.count({
          where: { gradingScaleId: parsed.data.id },
        });
        if (publishedResultCount > 0) {
          throw new UserFacingGradingError(
            "The scoring maximum is locked because published results use this scale. Create a new grading scale to change it."
          );
        }
      }

      const bands = toRuleBands(await getScaleBands(transaction, parsed.data.id));
      assertBandsValid(bands, parsed.data.maximumScore, scale.isActive);
      await transaction.assessmentGradingScale.update({
        where: { id: parsed.data.id },
        data: {
          name: parsed.data.name,
          maximumScore: parsed.data.maximumScore,
        },
      });
      await recordChange(
        transaction,
        admin,
        "assessment.grading-scale.updated",
        "Updated an assessment grading scale.",
        "AssessmentGradingScale",
        parsed.data.id,
        { maximumScore: parsed.data.maximumScore }
      );
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidateGradingPages();
    return { success: true };
  } catch (error) {
    return { success: false, error: getSafeError(error) };
  }
}

export async function createAssessmentGradeBand(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = bandInputSchema.omit({ id: true }).safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationMessage(parsed.error) };
  }

  try {
    await prisma.$transaction(async (transaction) => {
      await lockScale(transaction, parsed.data.gradingScaleId);
      const scale = await transaction.assessmentGradingScale.findUnique({
        where: { id: parsed.data.gradingScaleId },
        select: { maximumScore: true, isActive: true },
      });
      if (!scale) {
        throw new UserFacingGradingError("The selected grading scale was not found.");
      }

      const code = normalizeGradeCode(parsed.data.code);
      const currentBands = toRuleBands(
        await getScaleBands(transaction, parsed.data.gradingScaleId)
      );
      const candidate = [
        ...currentBands,
        { ...parsed.data, code },
      ];
      assertBandsValid(candidate, Number(scale.maximumScore), scale.isActive);

      const created = await transaction.assessmentGradeBand.create({
        data: {
          gradingScaleId: parsed.data.gradingScaleId,
          minimumScore: parsed.data.minimumScore,
          maximumScore: parsed.data.maximumScore,
          code,
          interpretation: parsed.data.interpretation,
        },
      });
      await recordChange(
        transaction,
        admin,
        "assessment.grading-band.created",
        "Added a grade band to an assessment grading scale.",
        "AssessmentGradeBand",
        created.id,
        { gradingScaleId: parsed.data.gradingScaleId, code }
      );
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidateGradingPages();
    return { success: true };
  } catch (error) {
    return { success: false, error: getSafeError(error) };
  }
}

export async function updateAssessmentGradeBand(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = bandUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationMessage(parsed.error) };
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const existing = await transaction.assessmentGradeBand.findUnique({
        where: { id: parsed.data.id },
        select: { gradingScaleId: true },
      });
      if (!existing || existing.gradingScaleId !== parsed.data.gradingScaleId) {
        throw new UserFacingGradingError("The selected grade band was not found in this scale.");
      }
      await lockScale(transaction, existing.gradingScaleId);
      const resultCount = await transaction.result.count({
        where: { gradingBandId: parsed.data.id },
      });
      if (resultCount > 0) {
        throw new UserFacingGradingError(
          "This grade band is used by published results and cannot be changed. Create a new grading scale for a revised policy."
        );
      }

      const scale = await transaction.assessmentGradingScale.findUnique({
        where: { id: existing.gradingScaleId },
        select: { maximumScore: true, isActive: true },
      });
      if (!scale) {
        throw new UserFacingGradingError("The selected grading scale was not found.");
      }
      const code = normalizeGradeCode(parsed.data.code);
      const currentBands = toRuleBands(
        await getScaleBands(transaction, existing.gradingScaleId)
      );
      const candidate = currentBands.map((band) =>
        band.id === parsed.data.id
          ? {
              ...parsed.data,
              id: parsed.data.id,
              code,
            }
          : band
      );
      assertBandsValid(candidate, Number(scale.maximumScore), scale.isActive);

      await transaction.assessmentGradeBand.update({
        where: { id: parsed.data.id },
        data: {
          minimumScore: parsed.data.minimumScore,
          maximumScore: parsed.data.maximumScore,
          code,
          interpretation: parsed.data.interpretation,
        },
      });
      await recordChange(
        transaction,
        admin,
        "assessment.grading-band.updated",
        "Updated an assessment grade band.",
        "AssessmentGradeBand",
        parsed.data.id,
        { gradingScaleId: existing.gradingScaleId, code }
      );
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidateGradingPages();
    return { success: true };
  } catch (error) {
    return { success: false, error: getSafeError(error) };
  }
}

export async function deleteAssessmentGradeBand(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = scaleIdSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "The selected grade band is invalid." };
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const band = await transaction.assessmentGradeBand.findUnique({
        where: { id: parsed.data },
        select: { id: true, code: true, gradingScaleId: true },
      });
      if (!band) {
        throw new UserFacingGradingError("The selected grade band was not found.");
      }
      await lockScale(transaction, band.gradingScaleId);
      const resultCount = await transaction.result.count({
        where: { gradingBandId: band.id },
      });
      if (resultCount > 0) {
        throw new UserFacingGradingError(
          "This grade band is used by published results and cannot be deleted."
        );
      }

      const scale = await transaction.assessmentGradingScale.findUnique({
        where: { id: band.gradingScaleId },
        select: { maximumScore: true, isActive: true },
      });
      if (!scale) {
        throw new UserFacingGradingError("The selected grading scale was not found.");
      }
      const remainingBands = toRuleBands(
        await getScaleBands(transaction, band.gradingScaleId)
      ).filter((candidate) => candidate.id !== band.id);
      assertBandsValid(
        remainingBands,
        Number(scale.maximumScore),
        scale.isActive
      );

      await transaction.assessmentGradeBand.delete({ where: { id: band.id } });
      await recordChange(
        transaction,
        admin,
        "assessment.grading-band.deleted",
        "Deleted an unused assessment grade band.",
        "AssessmentGradeBand",
        band.id,
        { gradingScaleId: band.gradingScaleId, code: band.code }
      );
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidateGradingPages();
    return { success: true };
  } catch (error) {
    return { success: false, error: getSafeError(error) };
  }
}

export async function setAssessmentGradingScaleActive(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = z.object({
    id: z.string().min(1).max(64),
    isActive: z.boolean(),
  }).safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationMessage(parsed.error) };
  }

  try {
    await prisma.$transaction(async (transaction) => {
      await lockScale(transaction, parsed.data.id);
      const scale = await transaction.assessmentGradingScale.findUnique({
        where: { id: parsed.data.id },
        select: { maximumScore: true, isActive: true },
      });
      if (!scale) {
        throw new UserFacingGradingError("The selected grading scale was not found.");
      }
      if (parsed.data.isActive) {
        assertBandsValid(
          toRuleBands(await getScaleBands(transaction, parsed.data.id)),
          Number(scale.maximumScore),
          true
        );
      }

      await transaction.assessmentGradingScale.update({
        where: { id: parsed.data.id },
        data: { isActive: parsed.data.isActive },
      });
      await recordChange(
        transaction,
        admin,
        parsed.data.isActive
          ? "assessment.grading-scale.activated"
          : "assessment.grading-scale.deactivated",
        parsed.data.isActive
          ? "Activated an assessment grading scale."
          : "Deactivated an assessment grading scale.",
        "AssessmentGradingScale",
        parsed.data.id
      );
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidateGradingPages();
    return { success: true };
  } catch (error) {
    return { success: false, error: getSafeError(error) };
  }
}

export async function assignGradingScaleToSession(input: unknown) {
  const admin = await getAdminAccount();
  if (!admin) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = assignmentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: getValidationMessage(parsed.error) };
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const sessions = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "AcademicSession"
        WHERE "id" = ${parsed.data.sessionId}
        FOR UPDATE
      `;
      if (sessions.length === 0) {
        throw new UserFacingGradingError("The selected academic session was not found.");
      }

      const gradingScaleId = parsed.data.gradingScaleId || null;
      if (gradingScaleId) {
        await lockScale(transaction, gradingScaleId);
        const scale = await transaction.assessmentGradingScale.findUnique({
          where: { id: gradingScaleId },
          select: { maximumScore: true, isActive: true },
        });
        if (!scale || !scale.isActive) {
          throw new UserFacingGradingError(
            "Assign only an active grading scale to an academic session."
          );
        }
        assertBandsValid(
          toRuleBands(await getScaleBands(transaction, gradingScaleId)),
          Number(scale.maximumScore),
          true
        );
      }

      await transaction.academicSession.update({
        where: { id: parsed.data.sessionId },
        data: { gradingScaleId },
      });
      await recordChange(
        transaction,
        admin,
        "academic.session.grading-scale.assigned",
        gradingScaleId
          ? "Assigned an assessment grading scale to an academic session."
          : "Removed the grading scale assignment from an academic session.",
        "AcademicSession",
        parsed.data.sessionId,
        gradingScaleId ? { gradingScaleId } : undefined
      );
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidateGradingPages();
    return { success: true };
  } catch (error) {
    return { success: false, error: getSafeError(error) };
  }
}
