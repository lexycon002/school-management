"use server";

import {
  ActivityCategory,
  ApplicationStatus,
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
  getWestAfricaDateKey,
  getGradeBandForScore,
  validateGradingBands,
  type AssessmentGradeBandInput,
} from "@/lib/assessmentGradingRules";
import prisma from "@/lib/prisma";

const createResultSchema = z.object({
  studentId: z.string().min(1).max(64),
  assessmentType: z.enum(["EXAM", "ASSIGNMENT"]),
  assessmentId: z.coerce.number().int().positive(),
  academicSessionId: z.string().min(1).max(64),
  score: z.preprocess(
    (value) => (value === null || value === "" ? undefined : value),
    z.coerce.number().int().min(0).max(99999)
  ),
});

export type ResultEntryOptions = {
  students: Array<{
    id: string;
    name: string;
    classId: number;
    className: string;
  }>;
  assessments: Array<{
    id: number;
    type: "EXAM" | "ASSIGNMENT";
    title: string;
    classId: number;
    className: string;
    assessmentDate: string;
  }>;
  sessions: Array<{
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    gradingScale: {
      id: string;
      name: string;
      maximumScore: number;
      isActive: boolean;
      bands: AssessmentGradeBandInput[];
    } | null;
  }>;
};

class UserFacingResultError extends Error {}

async function getResultActor() {
  try {
    return await requireActiveAccount([UserRole.ADMIN, UserRole.TEACHER]);
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return null;
    }
    throw error;
  }
}

function getSafeResultError(error: unknown): string {
  if (error instanceof UserFacingResultError) {
    return error.message;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return "A result for this student and assessment already exists.";
      case "P2025":
        return "The selected student, assessment, session, or grading scale could not be found.";
      case "P2034":
        return "Assessment data changed concurrently. Refresh and retry.";
      default:
        break;
    }
  }

  console.error("Assessment result could not be recorded", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return "The result could not be recorded. Please check the assessment and grading configuration.";
}

function sessionDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function bandsForRules(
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

export async function getResultEntryOptions(): Promise<ResultEntryOptions> {
  const actor = await requireActiveAccount([UserRole.ADMIN, UserRole.TEACHER]);
  const teacherScope =
    actor.role === UserRole.TEACHER
      ? {
          lesson: {
            is: { teacher: { is: { userId: actor.id } } },
          },
        }
      : {};
  const studentClassScope =
    actor.role === UserRole.TEACHER
      ? {
          class: {
            is: {
              lessons: {
                some: { teacher: { is: { userId: actor.id } } },
              },
            },
          },
        }
      : {};

  const [students, exams, assignments, sessions] = await Promise.all([
    prisma.student.findMany({
      where: {
        classId: { not: null },
        user: {
          is: {
            role: UserRole.STUDENT,
            isActive: true,
            applicationStatus: ApplicationStatus.APPROVED,
          },
        },
        ...studentClassScope,
      },
      orderBy: [{ surname: "asc" }, { id: "asc" }],
      select: {
        id: true,
        surname: true,
        classId: true,
        otherName: true,
        user: { select: { name: true } },
        class: { select: { name: true } },
      },
    }),
    prisma.exam.findMany({
      where: teacherScope,
      orderBy: [{ startTime: "desc" }, { id: "desc" }],
      select: {
        id: true,
        title: true,
        startTime: true,
        lesson: {
          select: { classId: true, class: { select: { name: true } } },
        },
      },
    }),
    prisma.assignment.findMany({
      where: teacherScope,
      orderBy: [{ dueDate: "desc" }, { id: "desc" }],
      select: {
        id: true,
        title: true,
        dueDate: true,
        lesson: {
          select: { classId: true, class: { select: { name: true } } },
        },
      },
    }),
    prisma.academicSession.findMany({
      orderBy: [{ startDate: "desc" }, { name: "desc" }],
      include: {
        gradingScale: {
          include: {
            bands: { orderBy: [{ minimumScore: "asc" }, { code: "asc" }] },
          },
        },
      },
    }),
  ]);

  return {
    students: students.flatMap((student) =>
      student.classId !== null && student.class
        ? [{
            id: student.id,
            name: [student.user.name, student.otherName, student.surname]
              .filter(Boolean)
              .join(" "),
            classId: student.classId,
            className: student.class.name,
          }]
        : []
    ),
    assessments: [
      ...exams.map((exam) => ({
        id: exam.id,
        type: "EXAM" as const,
        title: exam.title,
        classId: exam.lesson.classId,
        className: exam.lesson.class.name,
        assessmentDate: getWestAfricaDateKey(exam.startTime),
      })),
      ...assignments.map((assignment) => ({
        id: assignment.id,
        type: "ASSIGNMENT" as const,
        title: assignment.title,
        classId: assignment.lesson.classId,
        className: assignment.lesson.class.name,
        assessmentDate: getWestAfricaDateKey(assignment.dueDate),
      })),
    ],
    sessions: sessions.map((session) => ({
      id: session.id,
      name: session.name,
      startDate: sessionDateKey(session.startDate),
      endDate: sessionDateKey(session.endDate),
      gradingScale: session.gradingScale
        ? {
            id: session.gradingScale.id,
            name: session.gradingScale.name,
            maximumScore: Number(session.gradingScale.maximumScore),
            isActive: session.gradingScale.isActive,
            bands: bandsForRules(session.gradingScale.bands),
          }
        : null,
    })),
  };
}

export async function createAssessmentResult(input: unknown) {
  const actor = await getResultActor();
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  const parsed = createResultSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Enter valid result details.",
    };
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const assessment =
        parsed.data.assessmentType === "EXAM"
          ? await transaction.exam.findUnique({
              where: { id: parsed.data.assessmentId },
              select: {
                id: true,
                title: true,
                startTime: true,
                lesson: {
                  select: {
                    classId: true,
                    teacher: { select: { userId: true } },
                  },
                },
              },
            })
          : await transaction.assignment.findUnique({
              where: { id: parsed.data.assessmentId },
              select: {
                id: true,
                title: true,
                dueDate: true,
                lesson: {
                  select: {
                    classId: true,
                    teacher: { select: { userId: true } },
                  },
                },
              },
            });

      if (!assessment) {
        throw new UserFacingResultError("The selected assessment was not found.");
      }

      if (
        actor.role === UserRole.TEACHER &&
        assessment.lesson.teacher.userId !== actor.id
      ) {
        throw new UserFacingResultError("You may only record results for your own assessments.");
      }

      const assessmentDate = getWestAfricaDateKey(
        "startTime" in assessment ? assessment.startTime : assessment.dueDate
      );
      const session = await transaction.academicSession.findUnique({
        where: { id: parsed.data.academicSessionId },
        include: {
          gradingScale: {
            include: {
              bands: {
                orderBy: [{ minimumScore: "asc" }, { code: "asc" }],
              },
            },
          },
        },
      });
      if (!session) {
        throw new UserFacingResultError("The selected academic session was not found.");
      }
      if (
        assessmentDate < sessionDateKey(session.startDate) ||
        assessmentDate > sessionDateKey(session.endDate)
      ) {
        throw new UserFacingResultError(
          "The assessment date does not fall within the selected academic session."
        );
      }

      const student = await transaction.student.findFirst({
        where: {
          id: parsed.data.studentId,
          classId: assessment.lesson.classId,
          user: {
            is: {
              role: UserRole.STUDENT,
              isActive: true,
              applicationStatus: ApplicationStatus.APPROVED,
            },
          },
        },
        select: { id: true },
      });
      if (!student) {
        throw new UserFacingResultError(
          "Select an active, approved student in the assessment class."
        );
      }

      const scale = session.gradingScale;
      if (!scale || !scale.isActive) {
        throw new UserFacingResultError(
          "This academic session has no active grading scale. Assign and activate a valid scale before recording results."
        );
      }
      const bands = bandsForRules(scale.bands);
      const validation = validateGradingBands(
        bands,
        Number(scale.maximumScore),
        true
      );
      if (!validation.valid) {
        throw new UserFacingResultError(
          validation.error ?? "The session grading scale is invalid."
        );
      }
      if (parsed.data.score > Number(scale.maximumScore)) {
        throw new UserFacingResultError(
          `The score cannot exceed this scale's maximum of ${Number(scale.maximumScore)}.`
        );
      }
      const matchingBand = getGradeBandForScore(parsed.data.score, bands);
      if (!matchingBand?.id) {
        throw new UserFacingResultError(
          "No grade band covers this score. Review the assigned grading scale."
        );
      }

      const resultWhere =
        parsed.data.assessmentType === "EXAM"
          ? { studentId: student.id, examId: parsed.data.assessmentId }
          : { studentId: student.id, assignmentId: parsed.data.assessmentId };
      const existing = await transaction.result.findFirst({
        where: resultWhere,
        select: { id: true },
      });
      if (existing) {
        throw new UserFacingResultError(
          "A result for this student and assessment already exists."
        );
      }

      const result = await transaction.result.create({
        data: {
          score: parsed.data.score,
          studentId: student.id,
          academicSessionId: session.id,
          gradingScaleId: scale.id,
          gradingBandId: matchingBand.id,
          gradingScaleNameSnapshot: scale.name,
          gradingMaximumScoreSnapshot: scale.maximumScore,
          gradeCodeSnapshot: matchingBand.code,
          gradeInterpretationSnapshot: matchingBand.interpretation,
          ...(parsed.data.assessmentType === "EXAM"
            ? { examId: parsed.data.assessmentId }
            : { assignmentId: parsed.data.assessmentId }),
        },
      });
      await writeActivityLog(transaction, actor, {
        action: "assessment.result.published",
        category: ActivityCategory.RESULTS,
        description: "Recorded and published an assessment result.",
        entityType: "Result",
        entityId: String(result.id),
        metadata: {
          assessmentType: parsed.data.assessmentType,
          assessmentId: parsed.data.assessmentId,
          academicSessionId: session.id,
          gradingScaleId: scale.id,
          gradeCode: matchingBand.code,
          score: parsed.data.score,
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    revalidatePath("/dashboard/list/results");
    revalidatePath("/dashboard/admin/activity-centre");
    return { success: true };
  } catch (error) {
    return { success: false, error: getSafeResultError(error) };
  }
}
