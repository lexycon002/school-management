"use server";

import {
  ActivityCategory,
  ApplicationStatus,
  Prisma,
  UserRole,
} from "@prisma/client";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { requireActiveAccount } from "@/lib/authorization";
import { writeActivityLog, type ActivityActor } from "@/lib/activityLogService";
import {
  ApplicationDecisionSchema,
  BulkApplicationDecisionSchema,
  StudentApplicationDecisionSchema,
  StudentApplicationEditSchema,
  StudentApplicationQuerySchema,
} from "@/lib/applicationSchemas";
import {
  buildStudentApplicationWhere,
  getApplicationPageWindow,
} from "@/lib/applicationRules";
import {
  buildParentStudentApprovalEmail,
  buildStudentDecisionEmail,
} from "@/lib/email/emailNotificationFactory";
import type { EnqueueEmailInput } from "@/lib/email/emailTypes";
import {
  enqueueEmailNotification,
  processEmailNotificationSafely,
} from "@/lib/email/emailQueueService";

type ApplicationRole = Extract<UserRole, "STUDENT" | "TEACHER">;
const studentApplicationPageSize = 20;

const studentApplicationSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  applicationStatus: true,
  isActive: true,
  createdAt: true,
  reviewedAt: true,
  reviewNote: true,
  reviewedBy: { select: { name: true, email: true } },
  student: {
    select: {
      id: true,
      applicationReference: true,
      admissionNumber: true,
      surname: true,
      otherName: true,
      phone: true,
      birthday: true,
      sex: true,
      address: true,
      classId: true,
      gradeId: true,
      class: {
        select: { id: true, name: true, gradeId: true, isActive: true },
      },
      grade: {
        select: { id: true, level: true, displayName: true, isActive: true },
      },
    },
  },
} satisfies Prisma.UserSelect;

type StudentApplicationRecord = Prisma.UserGetPayload<{
  select: typeof studentApplicationSelect;
}>;

class AdmissionNumberCounterExhaustedError extends Error {
  constructor(enrollmentYear: number) {
    super(
      `Admission numbers for the ${enrollmentYear} enrollment year are exhausted.`
    );
    this.name = "AdmissionNumberCounterExhaustedError";
  }
}

async function allocateAdmissionNumber(
  transaction: Prisma.TransactionClient,
  enrollmentYear: number
): Promise<string> {
  const [counter] = await transaction.$queryRaw<
    Array<{ assignedNumber: number }>
  >`
    INSERT INTO "AdmissionNumberCounter" ("enrollmentYear", "nextNumber")
    VALUES (${enrollmentYear}, 2)
    ON CONFLICT ("enrollmentYear") DO UPDATE
    SET "nextNumber" = "AdmissionNumberCounter"."nextNumber" + 1
    WHERE "AdmissionNumberCounter"."nextNumber" < 2147483647
    RETURNING "nextNumber" - 1 AS "assignedNumber"
  `;
  if (!counter) {
    throw new AdmissionNumberCounterExhaustedError(enrollmentYear);
  }

  return `FGCI/${enrollmentYear}/${String(counter.assignedNumber).padStart(4, "0")}`;
}

export type StudentVerificationPageData = {
  applications: StudentApplicationRecord[];
  classes: { id: number; name: string; gradeId: number }[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  summary: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    inconsistent: number;
  };
};

const pageForRole = (role: ApplicationRole) =>
  role === UserRole.STUDENT
    ? "/dashboard/admin/student-applications"
    : "/dashboard/admin/teacher-applications";

async function decideApplications(
  role: ApplicationRole,
  userIds: string[],
  decision: "APPROVE" | "REJECT",
  reviewNote: string,
  actor: ActivityActor
): Promise<string[] | null> {
  const ids = [...new Set(userIds)];
  if (ids.length !== userIds.length || ids.length === 0) {
    return null;
  }
  if (ids.includes(actor.id)) {
    return null;
  }

  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "User"
      WHERE "id" IN (${Prisma.join(ids)})
      ORDER BY "id"
      FOR UPDATE
    `;

    const pending = await transaction.user.findMany({
      where: {
        id: { in: ids },
        role,
        applicationStatus: ApplicationStatus.PENDING,
        isActive: false,
      },
      select: {
        id: true,
        name: true,
        email: true,
        student: {
          select: {
            id: true,
            surname: true,
            otherName: true,
            grade: { select: { level: true } },
          },
        },
      },
    });

    if (
      pending.length !== ids.length ||
      (role === UserRole.STUDENT && pending.some((user) => !user.student))
    ) {
      return null;
    }

    if (decision === "APPROVE" && role === UserRole.TEACHER) {
      for (const applicant of pending) {
        await transaction.teacher.upsert({
          where: { userId: applicant.id },
          update: {},
          create: {
            userId: applicant.id,
          },
        });
      }
    }

    const result = await transaction.user.updateMany({
      where: {
        id: { in: ids },
        role,
        applicationStatus: ApplicationStatus.PENDING,
        isActive: false,
      },
      data: {
        applicationStatus:
          decision === "APPROVE"
            ? ApplicationStatus.APPROVED
            : ApplicationStatus.REJECTED,
        isActive: decision === "APPROVE",
        reviewedAt: new Date(),
        reviewedById: actor.id,
        reviewNote: reviewNote || null,
      },
    });

    if (result.count !== ids.length) {
      throw new Error("Application state changed during review");
    }

    for (const applicant of pending) {
      const subject = role === UserRole.STUDENT ? "student" : "teacher";
      const decisionLabel = decision === "APPROVE" ? "approved" : "rejected";
      await writeActivityLog(transaction, actor, {
        action: `admission.${subject}.${decisionLabel}`,
        category: ActivityCategory.ADMISSIONS,
        description: `${decisionLabel[0].toUpperCase()}${decisionLabel.slice(1)} a ${subject} application.`,
        entityType: "User",
        entityId: applicant.id,
        metadata: { decision, applicantRole: role },
      });
    }

    const emailIds: string[] = [];
    if (role === UserRole.STUDENT && decision === "REJECT") {
      for (const applicant of pending) {
        if (!applicant.student) {
          continue;
        }
        const notification = buildStudentDecisionEmail({
          userId: applicant.id,
          email: applicant.email,
          firstName: applicant.name,
          surname: applicant.student.surname,
          otherName: applicant.student.otherName,
          decision: "REJECTED",
        });
        if (notification) {
          emailIds.push(
            await enqueueEmailNotification(transaction, notification)
          );
        }
      }
    }

    return emailIds;
  });
}

export async function editStudentApplication(input: unknown) {
  const admin = await requireActiveAccount([UserRole.ADMIN]);
  const parsed = StudentApplicationEditSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Student application details are invalid." };
  }
  if (admin.id === parsed.data.userId) {
    return { success: false, error: "You cannot review your own application." };
  }

  try {
    const saved = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${parsed.data.userId} FOR UPDATE
      `;

      const application = await transaction.user.findFirst({
        where: {
          id: parsed.data.userId,
          role: UserRole.STUDENT,
          applicationStatus: ApplicationStatus.PENDING,
          isActive: false,
        },
        select: { id: true, student: { select: { id: true } } },
      });
      if (!application?.student) {
        return false;
      }

      const emailConflict = await transaction.user.findFirst({
        where: {
          id: { not: application.id },
          email: { equals: parsed.data.email, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (emailConflict) {
        return false;
      }

      await transaction.user.update({
        where: { id: application.id },
        data: {
          name: parsed.data.firstName,
          email: parsed.data.email,
          username: parsed.data.email,
          phone: parsed.data.phone,
        },
      });
      await transaction.student.update({
        where: { id: application.student.id },
        data: {
          surname: parsed.data.surname,
          otherName: parsed.data.otherName || null,
          phone: parsed.data.phone,
          birthday: parsed.data.birthday,
          sex: parsed.data.sex,
          address: parsed.data.address,
        },
      });
      await writeActivityLog(transaction, admin, {
        action: "admission.student_application.updated",
        category: ActivityCategory.ADMISSIONS,
        description: "Updated a pending student application.",
        entityType: "User",
        entityId: application.id,
        metadata: { updatedFields: ["personalDetails"] },
      });
      return true;
    });

    revalidatePath(pageForRole(UserRole.STUDENT));
    return saved
      ? { success: true }
      : { success: false, error: "Application changed or conflicts with another record." };
  } catch (error) {
    console.error("Student application update failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { success: false, error: "Student application could not be updated." };
  }
}

export async function reviewStudentApplication(input: unknown) {
  const admin = await requireActiveAccount([UserRole.ADMIN]);
  const parsed = StudentApplicationDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ?? "Review details are invalid.",
    };
  }
  if (admin.id === parsed.data.userId) {
    return { success: false, error: "You cannot review your own application." };
  }

  try {
    const outcome = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${parsed.data.userId} FOR UPDATE
      `;

      const application = await transaction.user.findFirst({
        where: {
          id: parsed.data.userId,
          role: UserRole.STUDENT,
          applicationStatus: ApplicationStatus.PENDING,
        },
        select: {
          id: true,
          isActive: true,
          name: true,
          email: true,
          student: {
            select: {
              id: true,
              applicationReference: true,
              classId: true,
              gradeId: true,
              surname: true,
              otherName: true,
              grade: { select: { level: true } },
              parents: {
                select: {
                  id: true,
                  surname: true,
                  user: { select: { email: true, name: true } },
                },
              },
            },
          },
        },
      });
      if (!application) {
        return {
          success: false as const,
          emailNotificationIds: [],
          error: null,
        };
      }

      let verifiedClassName: string | null = null;
      let assignedAdmissionNumber: string | null = null;
      if (parsed.data.decision === "APPROVE") {
        if (application.isActive) {
          return {
            success: false as const,
            emailNotificationIds: [],
            error: null,
          };
        }
        const student = application.student;
        if (
          !student ||
          student.classId !== (parsed.data.requestedClassId ?? null) ||
          student.gradeId !== parsed.data.requestedGradeId ||
          parsed.data.verifiedClassId === undefined
        ) {
          return {
            success: false as const,
            emailNotificationIds: [],
            error: null,
          };
        }

        const verifiedClassId = parsed.data.verifiedClassId;
        const verifiedClass = await transaction.class.findFirst({
          where: {
            id: verifiedClassId,
            gradeId: student.gradeId,
            isActive: true,
            grade: { is: { isActive: true } },
          },
          select: { id: true, name: true },
        });
        if (!verifiedClass) {
          return {
            success: false as const,
            emailNotificationIds: [],
            error: null,
          };
        }

        verifiedClassName = verifiedClass.name;
        const activeSession = await transaction.academicSession.findFirst({
          where: { isActive: true },
          select: { startDate: true },
        });
        if (!activeSession) {
          return {
            success: false as const,
            emailNotificationIds: [],
            error:
              "An active academic session is required to assign an admission number.",
          };
        }
        const enrollmentYear = activeSession.startDate.getUTCFullYear();
        assignedAdmissionNumber = await allocateAdmissionNumber(
          transaction,
          enrollmentYear
        );
        await transaction.student.update({
          where: { id: student.id },
          data: {
            classId: verifiedClassId,
            admissionNumber: assignedAdmissionNumber,
            enrollmentYear,
          },
        });
      }

      const result = await transaction.user.updateMany({
        where: {
          id: application.id,
          role: UserRole.STUDENT,
          applicationStatus: ApplicationStatus.PENDING,
          ...(parsed.data.decision === "APPROVE" ? { isActive: false } : {}),
        },
        data: {
          applicationStatus:
            parsed.data.decision === "APPROVE"
              ? ApplicationStatus.APPROVED
              : ApplicationStatus.REJECTED,
          isActive: parsed.data.decision === "APPROVE",
          reviewedAt: new Date(),
          reviewedById: admin.id,
          reviewNote: parsed.data.reviewNote || null,
        },
      });
      if (result.count !== 1) {
        throw new Error("Student application state changed during review");
      }

      const decisionLabel =
        parsed.data.decision === "APPROVE" ? "approved" : "rejected";
      await writeActivityLog(transaction, admin, {
        action: `admission.student.${decisionLabel}`,
        category: ActivityCategory.ADMISSIONS,
        description: `${decisionLabel[0].toUpperCase()}${decisionLabel.slice(1)} a student application.`,
        entityType: "User",
        entityId: application.id,
        metadata: {
          decision: parsed.data.decision,
          ...(parsed.data.decision === "APPROVE"
            ? {
                requestedClassId: parsed.data.requestedClassId,
                requestedGradeId: parsed.data.requestedGradeId,
                verifiedClassId: parsed.data.verifiedClassId,
                verifiedGradeId: application.student?.gradeId,
              }
            : {}),
        },
      });

      const studentApplicationReference =
        application.student?.applicationReference ?? undefined;
      const notifications: EnqueueEmailInput[] = [];
      if (parsed.data.decision === "APPROVE") {
        const student = application.student;
        if (!student || !verifiedClassName || !assignedAdmissionNumber) {
          throw new Error(
            "Approved application is missing its verified assignment or admission number."
          );
        }
        const notification = buildStudentDecisionEmail({
          userId: application.id,
          email: application.email,
          firstName: application.name,
          surname: student.surname,
          otherName: student.otherName,
          decision: "APPROVED",
          ...(studentApplicationReference
            ? { applicationReference: studentApplicationReference }
            : {}),
          admissionNumber: assignedAdmissionNumber,
          gradeLevel: student.grade.level,
          classArm: verifiedClassName,
        });
        if (notification) {
          notifications.push(notification);
        }
      } else {
        const notification = buildStudentDecisionEmail({
          userId: application.id,
          email: application.email,
          firstName: application.name,
          surname: application.student?.surname ?? "",
          otherName: application.student?.otherName,
          decision: "REJECTED",
        });
        if (notification) {
          notifications.push(notification);
        }
      }

      if (parsed.data.decision === "APPROVE") {
        const student = application.student;
        if (!student || !verifiedClassName || !assignedAdmissionNumber) {
          throw new Error("Approved application is missing its verified assignment.");
        }
        if (student.parents.length === 0) {
          console.warn(
            "Student approval has no linked parent or guardian email recipient.",
            { studentUserId: application.id }
          );
        }

        for (const parent of student.parents) {
          if (!parent.user.email?.trim()) {
            console.warn(
              "Student approval parent notification queued for Admin review because the linked parent has no email.",
              { studentUserId: application.id, parentId: parent.id }
            );
          }

          notifications.push(
            buildParentStudentApprovalEmail({
              studentUserId: application.id,
              parentId: parent.id,
              email: parent.user.email ?? "",
              parentName: [parent.user.name, parent.surname]
                .map((part) => part?.trim())
                .filter((part): part is string => Boolean(part))
                .join(" "),
              studentName: [
                application.name,
                student.otherName,
                student.surname,
              ]
                .map((part) => part?.trim())
                .filter((part): part is string => Boolean(part))
                .join(" "),
              ...(studentApplicationReference
                ? { applicationReference: studentApplicationReference }
                : {}),
              admissionNumber: assignedAdmissionNumber,
              gradeLevel: student.grade.level,
              classArm: verifiedClassName,
            })
          );
        }
      }

      const emailNotificationIds: string[] = [];
      for (const notification of notifications) {
        emailNotificationIds.push(
          await enqueueEmailNotification(transaction, notification)
        );
      }

      return { success: true as const, emailNotificationIds, error: null };
    });
    if (outcome.success) {
      await Promise.all(
        outcome.emailNotificationIds.map(processEmailNotificationSafely)
      );
    }
    revalidatePath(pageForRole(UserRole.STUDENT));
    return outcome.success
      ? { success: true }
      : {
          success: false,
          error:
            outcome.error ??
            "Application changed, the requested assignment is stale, or the final class and grade are not active and valid. Refresh and review again.",
        };
  } catch (error) {
    if (error instanceof AdmissionNumberCounterExhaustedError) {
      return {
        success: false,
        error: error.message,
      };
    }
    console.error("Student application review failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { success: false, error: "Student application review could not be completed." };
  }
}

export async function bulkReviewStudentApplications(input: unknown) {
  const admin = await requireActiveAccount([UserRole.ADMIN]);
  const parsed = BulkApplicationDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Review details are invalid." };
  }
  if (parsed.data.decision === "APPROVE") {
    return {
      success: false,
      error: "Each student assignment must be reviewed individually before approval.",
    };
  }

  try {
    const emailNotificationIds = await decideApplications(
      UserRole.STUDENT,
      parsed.data.userIds,
      parsed.data.decision,
      parsed.data.reviewNote,
      admin
    );
    if (emailNotificationIds) {
      await Promise.all(
        emailNotificationIds.map(processEmailNotificationSafely)
      );
    }
    revalidatePath(pageForRole(UserRole.STUDENT));
    return emailNotificationIds !== null
      ? { success: true }
      : { success: false, error: "One or more selected applications are no longer pending." };
  } catch (error) {
    console.error("Bulk student application review failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { success: false, error: "Selected student applications could not be reviewed." };
  }
}

export async function reviewTeacherApplication(input: unknown) {
  const admin = await requireActiveAccount([UserRole.ADMIN]);
  const parsed = ApplicationDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Review details are invalid." };
  }

  try {
    const success = await decideApplications(
      UserRole.TEACHER,
      [parsed.data.userId],
      parsed.data.decision,
      parsed.data.reviewNote,
      admin
    );
    revalidatePath(pageForRole(UserRole.TEACHER));
    return success !== null
      ? { success: true }
      : { success: false, error: "Application is no longer pending or cannot be reviewed." };
  } catch (error) {
    console.error("Teacher application review failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { success: false, error: "Teacher application review could not be completed." };
  }
}

export async function bulkReviewTeacherApplications(input: unknown) {
  const admin = await requireActiveAccount([UserRole.ADMIN]);
  const parsed = BulkApplicationDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Review details are invalid." };
  }

  try {
    const success = await decideApplications(
      UserRole.TEACHER,
      parsed.data.userIds,
      parsed.data.decision,
      parsed.data.reviewNote,
      admin
    );
    revalidatePath(pageForRole(UserRole.TEACHER));
    return success !== null
      ? { success: true }
      : { success: false, error: "One or more selected applications are no longer pending." };
  } catch (error) {
    console.error("Bulk teacher application review failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { success: false, error: "Selected teacher applications could not be reviewed." };
  }
}

export async function listApplicationHistory(
  role: ApplicationRole,
  statuses: readonly ApplicationStatus[]
) {
  await requireActiveAccount([UserRole.ADMIN]);
  return prisma.user.findMany({
    where: {
      role,
      applicationStatus: { in: [...statuses] },
      ...(statuses.includes(ApplicationStatus.PENDING)
        ? {}
        : { reviewedAt: { not: null } }),
    },
    orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      applicationStatus: true,
      isActive: true,
      createdAt: true,
      reviewedAt: true,
      reviewNote: true,
      reviewedBy: { select: { name: true, email: true } },
      student: {
        select: {
          applicationReference: true,
          admissionNumber: true,
          surname: true,
          otherName: true,
          phone: true,
          birthday: true,
          sex: true,
          address: true,
          class: { select: { id: true, name: true, gradeId: true } },
        },
      },
    },
  });
}

export async function listApplicationClasses() {
  await requireActiveAccount([UserRole.ADMIN]);
  return prisma.class.findMany({
    where: {
      isActive: true,
      grade: { is: { isActive: true } },
    },
    orderBy: [{ gradeId: "asc" }, { name: "asc" }],
    select: { id: true, name: true, gradeId: true, grade: { select: { level: true } } },
  });
}

export async function listStudentVerificationPage(
  input: unknown
): Promise<
  | { success: true; data: StudentVerificationPageData }
  | { success: false; error: string }
> {
  await requireActiveAccount([UserRole.ADMIN]);
  const parsed = StudentApplicationQuerySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Application filters are invalid." };
  }

  try {
    const applicationWhere = buildStudentApplicationWhere({
      status: parsed.data.status,
      search: parsed.data.search,
    });
    const allApplicationsWhere = buildStudentApplicationWhere({
      status: "ALL",
      search: "",
    });
    const pendingWhere: Prisma.UserWhereInput = {
      role: UserRole.STUDENT,
      applicationStatus: ApplicationStatus.PENDING,
    };
    const [total, summaryTotal, pending, approved, rejected, inconsistent] =
      await Promise.all([
        prisma.user.count({ where: applicationWhere }),
        prisma.user.count({ where: allApplicationsWhere }),
        prisma.user.count({ where: pendingWhere }),
        prisma.user.count({
          where: {
            role: UserRole.STUDENT,
            applicationStatus: ApplicationStatus.APPROVED,
          },
        }),
        prisma.user.count({
          where: {
            role: UserRole.STUDENT,
            applicationStatus: ApplicationStatus.REJECTED,
          },
        }),
        prisma.user.count({
          where: {
            ...pendingWhere,
            OR: [{ student: { is: null } }, { isActive: true }],
          },
        }),
      ]);
    const pageWindow = getApplicationPageWindow(
      parsed.data.page,
      studentApplicationPageSize,
      total
    );
    const [applications, classes] = await Promise.all([
      prisma.user.findMany({
        where: applicationWhere,
        orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }],
        skip: pageWindow.skip,
        take: pageWindow.take,
        select: studentApplicationSelect,
      }),
      prisma.class.findMany({
        where: {
          isActive: true,
          grade: { is: { isActive: true } },
        },
        orderBy: [{ gradeId: "asc" }, { name: "asc" }],
        select: { id: true, name: true, gradeId: true },
      }),
    ]);

    return {
      success: true,
      data: {
        applications,
        classes,
        page: pageWindow.page,
        pageSize: pageWindow.take,
        total,
        totalPages: pageWindow.totalPages,
        summary: {
          total: summaryTotal,
          pending,
          approved,
          rejected,
          inconsistent,
        },
      },
    };
  } catch (error) {
    console.error("Student verification list failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      success: false,
      error: "Student applications could not be loaded. Please try again.",
    };
  }
}
