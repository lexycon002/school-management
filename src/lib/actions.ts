"use server";

import prisma from "./prisma";
import bcrypt from "bcryptjs";
import { ActivityCategory, Prisma, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import {
  AccessDeniedError,
  requireActiveAccount,
  requireTeacherLessonAssignment,
} from "./authorization";
import {
  type ActivityActor,
  type ActivityLogInput,
  runAuditedOperation,
  writeActivityLog,
} from "./activityLogService";

import {
  createSubjectSchema,
  updateSubjectSchema,
  deleteSubjectSchema,
  createClassSchema,
  updateClassSchema,
  deleteClassSchema,
  setClassActiveSchema,
  createGradeSchema,
  setGradeActiveSchema,
  createTeacherSchema,
  updateTeacherSchema,
  deleteTeacherSchema,
  createStudentSchema,
  updateStudentSchema,
  deleteStudentSchema,
  createExamSchema,
  updateExamSchema,
  deleteExamSchema,
  updateParentSchema,
  deleteParentSchema,
  CreateSubjectSchema,
  UpdateSubjectSchema,
  DeleteSubjectSchema,
  CreateClassSchema,
  UpdateClassSchema,
  DeleteClassSchema,
  SetClassActiveSchema,
  CreateGradeSchema,
  SetGradeActiveSchema,
  CreateTeacherSchema,
  UpdateTeacherSchema,
  DeleteTeacherSchema,
  CreateStudentSchema,
  UpdateStudentSchema,
  DeleteStudentSchema,
  CreateExamSchema,
  UpdateExamSchema,
  DeleteExamSchema,
  CreateParentSchema,
  UpdateParentSchema,
  DeleteParentSchema,
} from "./formValidationSchemas";
import { getSchoolGradeLabel } from "./studentRegistrationGrades";
import { buildParentStudentLinkedEmail } from "./email/emailNotificationFactory";
import {
  enqueueEmailNotification,
  processEmailNotificationSafely,
} from "./email/emailQueueService";

async function authorizeAction(roles: readonly UserRole[]) {
  try {
    return await requireActiveAccount(roles);
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return null;
    }
    throw error;
  }
}

async function auditedMutation<T>(
  actor: ActivityActor,
  operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  eventForResult: (result: T) => ActivityLogInput,
  options?: { isolationLevel?: Prisma.TransactionIsolationLevel }
): Promise<T> {
  return prisma.$transaction(
    (transaction) =>
      runAuditedOperation(
        transaction,
        actor,
        () => operation(transaction),
        eventForResult
      ),
    options
  );
}

async function validateStudentClassGrade(
  transaction: Prisma.TransactionClient,
  classId: number,
  gradeId: number
): Promise<{ valid: true } | { valid: false; error: string }> {
  const classes = await transaction.$queryRaw<
    Array<{ id: number; gradeId: number }>
  >`
    SELECT "id", "gradeId"
    FROM "Class"
    WHERE "id" = ${classId}
    FOR SHARE
  `;
  const selectedClass = classes[0];
  if (!selectedClass) {
    return { valid: false, error: "Select a valid class." };
  }
  if (selectedClass.gradeId !== gradeId) {
    return {
      valid: false,
      error: "The selected class does not belong to the selected grade.",
    };
  }
  return { valid: true };
}

async function teacherCanManageExam(
  teacherUserId: string,
  examId: number
): Promise<boolean> {
  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: { lesson: { select: { teacher: { select: { userId: true } } } } },
  });
  return exam?.lesson.teacher.userId === teacherUserId;
}

//
// ---------------- SUBJECT ----------------
//
export async function createSubject(data: CreateSubjectSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = createSubjectSchema.parse(data);
    await auditedMutation(
      actor,
      (transaction) =>
        transaction.subject.create({
          data: {
            name: input.name,
            teachers: {
              connect: input.teachers.map((id) => ({ id })),
            },
          },
        }),
      (subject) => ({
        action: "academic.subject.created",
        category: ActivityCategory.ACADEMIC,
        description: "Created a subject.",
        entityType: "Subject",
        entityId: String(subject.id),
      })
    );
    return { success: true };
  } catch (err) {
    console.error("createSubject error:", err);
    return { success: false, error: "Subject creation failed; no changes were saved." };
  }
}

export async function updateSubject(data: UpdateSubjectSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = updateSubjectSchema.parse(data);
    await auditedMutation(
      actor,
      (transaction) =>
        transaction.subject.update({
          where: { id: input.id },
          data: {
            name: input.name,
            teachers: {
              set: input.teachers.map((id) => ({ id })),
            },
          },
        }),
      (subject) => ({
        action: "academic.subject.updated",
        category: ActivityCategory.ACADEMIC,
        description: "Updated a subject and its teacher assignments.",
        entityType: "Subject",
        entityId: String(subject.id),
        metadata: { assignedTeacherCount: input.teachers.length },
      })
    );
    return { success: true };
  } catch (err) {
    console.error("updateSubject error:", err);
    return { success: false, error: "Subject update failed; no changes were saved." };
  }
}

export async function deleteSubject(data: DeleteSubjectSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = deleteSubjectSchema.parse(data);
    await auditedMutation(
      actor,
      (transaction) =>
        transaction.subject.delete({ where: { id: input.id } }),
      (subject) => ({
        action: "academic.subject.deleted",
        category: ActivityCategory.ACADEMIC,
        description: "Deleted a subject.",
        entityType: "Subject",
        entityId: String(subject.id),
      })
    );
    return { success: true };
  } catch (err) {
    console.error("deleteSubject error:", err);
    return { success: false, error: "Subject deletion failed; no changes were saved." };
  }
}

// ---------------- PARENT ----------------
//
export async function createParent(data: CreateParentSchema) {
  if (!(await authorizeAction([UserRole.ADMIN]))) {
    return { success: false, error: "Not authorized." };
  }

  void data;
  return {
    success: false,
    error: "Parent accounts must use the trusted-contact registration workflow.",
  };
}

export async function updateParent(data: UpdateParentSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = updateParentSchema.parse(data);
    const updateData = {
      username: input.username,
      name: input.name,
      email: input.email?.trim() || null,
      ...(input.password?.trim()
        ? { password: await bcrypt.hash(input.password, 10) }
        : {}),
    };

    await auditedMutation(
      actor,
      (transaction) =>
        transaction.parent.update({
          where: { id: input.id },
          data: {
            surname: input.surname,
            phone: input.phone,
            address: input.address,
            img: input.img || null,
            bloodType: input.bloodType,
            user: {
              update: updateData,
            },
          },
        }),
      (parent) => ({
        action: "parent.profile.updated",
        category: ActivityCategory.PARENT_COMMUNICATION,
        description: "Updated a parent profile.",
        entityType: "Parent",
        entityId: parent.id,
      })
    );
    return { success: true };
  } catch (err) {
    console.error("updateParent error:", err);
    return { success: false };
  }
}

export async function deleteParent(data: DeleteParentSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = deleteParentSchema.parse(data);
    await auditedMutation(
      actor,
      (transaction) =>
        transaction.parent.delete({ where: { id: input.id } }),
      (parent) => ({
        action: "parent.profile.deleted",
        category: ActivityCategory.PARENT_COMMUNICATION,
        description: "Deleted a parent profile.",
        entityType: "Parent",
        entityId: parent.id,
      })
    );
    return { success: true };
  } catch (err) {
    console.error("deleteParent error:", err);
    return { success: false };
  }
}

//
// ---------------- CLASS ----------------
//
class ClassActionError extends Error {}

function getClassActionError(error: unknown, fallback: string): string {
  if (error instanceof ClassActionError) {
    return error.message;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return "A class with this name already exists in the selected grade.";
      case "P2025":
        return "The selected class, grade or supervisor could not be found.";
      case "P2034":
        return "Academic data changed at the same time. Refresh and try again.";
      default:
        return fallback;
    }
  }

  console.error("Class management action failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return fallback;
}

function getGradeActionError(error: unknown, fallback: string): string {
  if (error instanceof ClassActionError) {
    return error.message;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return "This grade level is already configured.";
    }
    if (error.code === "P2034") {
      return "Grade data changed at the same time. Refresh and try again.";
    }
  }

  return getClassActionError(error, fallback);
}

async function validateGradeLevelIsAvailable(
  transaction: Prisma.TransactionClient,
  level: number
): Promise<void> {
  const existing = await transaction.grade.findUnique({
    where: { level },
    select: { id: true },
  });
  if (existing) {
    throw new ClassActionError("This grade level is already configured.");
  }
}

async function validateClassReferences(
  transaction: Prisma.TransactionClient,
  gradeId: number,
  supervisorId: string | undefined,
  requireActiveGrade = true
): Promise<void> {
  const grade = await transaction.grade.findUnique({
    where: { id: gradeId },
    select: { isActive: true, level: true },
  });
  if (!grade) {
    throw new ClassActionError("Select an existing grade.");
  }
  if (!getSchoolGradeLabel(grade.level)) {
    throw new ClassActionError("Classes must belong to one of the six supported grade levels.");
  }
  if (requireActiveGrade && !grade.isActive) {
    throw new ClassActionError("Classes must belong to an active grade.");
  }

  if (!supervisorId) {
    return;
  }

  const supervisor = await transaction.teacher.findFirst({
    where: {
      id: supervisorId,
      user: {
        is: {
          role: UserRole.TEACHER,
          isActive: true,
          applicationStatus: "APPROVED",
        },
      },
    },
    select: { id: true },
  });
  if (!supervisor) {
    throw new ClassActionError("Select an active, approved teacher as supervisor.");
  }
}

async function validateClassNameIsUnique(
  transaction: Prisma.TransactionClient,
  name: string,
  gradeId: number,
  excludeId?: number
): Promise<void> {
  const duplicate = await transaction.class.findFirst({
    where: {
      gradeId,
      name: { equals: name, mode: "insensitive" },
      ...(excludeId === undefined ? {} : { id: { not: excludeId } }),
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new ClassActionError("A class with this name already exists in the selected grade.");
  }
}

export async function createClass(data: CreateClassSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = createClassSchema.parse(data);
    await prisma.$transaction(
      async (transaction) => {
        await validateClassReferences(
          transaction,
          input.gradeId,
          input.supervisorId || undefined
        );
        await validateClassNameIsUnique(
          transaction,
          input.name,
          input.gradeId
        );
        const schoolClass = await transaction.class.create({
          data: {
            name: input.name,
            capacity: input.capacity,
            gradeId: input.gradeId,
            supervisorId: input.supervisorId || null,
          },
        });
        await writeActivityLog(transaction, actor, {
          action: "academic.class.created",
          category: ActivityCategory.ACADEMIC,
          description: "Created a class.",
          entityType: "Class",
          entityId: String(schoolClass.id),
          metadata: { gradeId: input.gradeId },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
    revalidatePath("/dashboard/list/classes");
    revalidatePath("/dashboard/list/grades");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: getClassActionError(error, "Unable to create class."),
    };
  }
}

export async function updateClass(data: UpdateClassSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = updateClassSchema.parse(data);
    await prisma.$transaction(
      async (transaction) => {
        const existingClass = await transaction.class.findUnique({
          where: { id: input.id },
          select: { id: true },
        });
        if (!existingClass) {
          throw new ClassActionError("The selected class could not be found.");
        }

        await validateClassReferences(
          transaction,
          input.gradeId,
          input.supervisorId || undefined
        );
        await validateClassNameIsUnique(
          transaction,
          input.name,
          input.gradeId,
          existingClass.id
        );
        await transaction.class.update({
          where: { id: input.id },
          data: {
            name: input.name,
            capacity: input.capacity,
            gradeId: input.gradeId,
            supervisorId: input.supervisorId || null,
          },
        });
        await writeActivityLog(transaction, actor, {
          action: "academic.class.updated",
          category: ActivityCategory.ACADEMIC,
          description: "Updated class details or teacher assignment.",
          entityType: "Class",
          entityId: String(input.id),
          metadata: { gradeId: input.gradeId },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
    revalidatePath("/dashboard/list/classes");
    revalidatePath("/dashboard/list/grades");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: getClassActionError(error, "Unable to update class."),
    };
  }
}

export async function deleteClass(data: DeleteClassSchema) {
  if (!(await authorizeAction([UserRole.ADMIN]))) {
    return { success: false, error: "Not authorized." };
  }

  if (!deleteClassSchema.safeParse(data).success) {
    return { success: false, error: "Select a valid class." };
  }
  return {
    success: false,
    error: "Classes cannot be deleted. Deactivate the class instead.",
  };
}

export async function setClassActive(data: SetClassActiveSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = setClassActiveSchema.parse(data);
    await prisma.$transaction(
      async (transaction) => {
        const schoolClass = await transaction.class.findUnique({
          where: { id: input.id },
          select: { id: true, gradeId: true, isActive: true },
        });
        if (!schoolClass) {
          throw new ClassActionError("The selected class could not be found.");
        }

        if (input.isActive) {
          await validateClassReferences(transaction, schoolClass.gradeId, undefined);
        }

        await transaction.class.update({
          where: { id: input.id },
          data: { isActive: input.isActive },
        });
        await writeActivityLog(transaction, actor, {
          action: input.isActive
            ? "academic.class.activated"
            : "academic.class.deactivated",
          category: ActivityCategory.ACADEMIC,
          description: input.isActive
            ? "Activated a class."
            : "Deactivated a class.",
          entityType: "Class",
          entityId: schoolClass.id.toString(),
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
    revalidatePath("/dashboard/list/classes");
    revalidatePath("/dashboard/list/grades");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: getClassActionError(error, "Unable to update class status."),
    };
  }
}

export async function createGrade(data: CreateGradeSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = createGradeSchema.parse(data);
    const displayName = getSchoolGradeLabel(input.level);
    if (!displayName) {
      throw new ClassActionError("Select one of the six supported grade levels.");
    }
    const grade = await auditedMutation(
      actor,
      async (transaction) => {
        await validateGradeLevelIsAvailable(transaction, input.level);
        return transaction.grade.create({
          data: {
            level: input.level,
            displayName,
          },
        });
      },
      (createdGrade) => ({
        action: "academic.grade.created",
        category: ActivityCategory.ACADEMIC,
        description: "Created a grade.",
        entityType: "Grade",
        entityId: String(createdGrade.id),
        metadata: { level: input.level },
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
    revalidatePath("/dashboard/list/grades");
    revalidatePath("/dashboard/list/classes");
    revalidatePath("/sign-up/student");
    return { success: true, gradeId: grade.id };
  } catch (error) {
    return {
      success: false,
      error: getGradeActionError(error, "Unable to create grade."),
    };
  }
}

export async function setGradeActive(data: SetGradeActiveSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = setGradeActiveSchema.parse(data);
    await prisma.$transaction(
      async (transaction) => {
        const grade = await transaction.grade.findUnique({
          where: { id: input.id },
          select: { id: true, isActive: true },
        });
        if (!grade) {
          throw new ClassActionError("The selected grade could not be found.");
        }

        if (grade.isActive && !input.isActive) {
          const [classCount, studentCount] = await Promise.all([
            transaction.class.count({ where: { gradeId: grade.id } }),
            transaction.student.count({ where: { gradeId: grade.id } }),
          ]);
          if (classCount > 0 || studentCount > 0) {
            throw new ClassActionError(
              `Cannot deactivate this grade while ${classCount} class arm(s) and ${studentCount} student(s) reference it. Keep the grade active to preserve registration and assignment integrity.`
            );
          }
        }

        await transaction.grade.update({
          where: { id: grade.id },
          data: { isActive: input.isActive },
        });
        await writeActivityLog(transaction, actor, {
          action: input.isActive
            ? "academic.grade.activated"
            : "academic.grade.deactivated",
          category: ActivityCategory.ACADEMIC,
          description: input.isActive
            ? "Activated a grade."
            : "Deactivated a grade.",
          entityType: "Grade",
          entityId: String(grade.id),
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
    revalidatePath("/dashboard/list/grades");
    revalidatePath("/dashboard/list/classes");
    revalidatePath("/sign-up/student");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: getClassActionError(error, "Unable to update grade status."),
    };
  }
}

//
// ---------------- TEACHER ----------------
//
export async function createTeacher(data: CreateTeacherSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = createTeacherSchema.parse(data);
    const hashedPassword = await bcrypt.hash(input.password, 10);

    await auditedMutation(
      actor,
      (transaction) =>
        transaction.teacher.create({
          data: {
            surname: input.surname,
            phone: input.phone || null,
            address: input.address,
            img: input.img || null,
            bloodType: input.bloodType,
            sex: input.sex,
            birthday: new Date(input.birthday),
            user: {
              create: {
                username: input.username,
                password: hashedPassword,
                name: input.name,
                email: input.email?.trim() || null,
                role: "TEACHER",
              },
            },
          },
        }),
      (teacher) => ({
        action: "teacher.created",
        category: ActivityCategory.TEACHERS,
        description: "Created a teacher account.",
        entityType: "Teacher",
        entityId: teacher.id,
      })
    );

    return { success: true };
  } catch (err) {
    console.error("createTeacher error:", err);
    return { success: false };
  }
}

export async function updateTeacher(data: UpdateTeacherSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = updateTeacherSchema.parse(data);
    const updateData = {
      username: input.username,
      name: input.name,
      email: input.email?.trim() || null,
      ...(input.password?.trim()
        ? { password: await bcrypt.hash(input.password, 10) }
        : {}),
    };

    await auditedMutation(
      actor,
      (transaction) =>
        transaction.teacher.update({
          where: { id: input.id },
          data: {
            surname: input.surname,
            phone: input.phone || null,
            address: input.address,
            img: input.img || null,
            bloodType: input.bloodType,
            sex: input.sex,
            birthday: new Date(input.birthday),
            subjects: input.subjects
              ? {
                  set: input.subjects.map((id) => ({ id })),
                }
              : undefined,
            user: {
              update: updateData,
            },
          },
        }),
      (teacher) => ({
        action: "teacher.updated",
        category: ActivityCategory.TEACHERS,
        description: "Updated a teacher profile or subject assignment.",
        entityType: "Teacher",
        entityId: teacher.id,
        metadata: { assignedSubjectCount: input.subjects?.length ?? 0 },
      })
    );
    return { success: true };
  } catch (err) {
    console.error("updateTeacher error:", err);
    return { success: false };
  }
}

export async function deleteTeacher(data: DeleteTeacherSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = deleteTeacherSchema.parse(data);
    await auditedMutation(
      actor,
      (transaction) =>
        transaction.teacher.delete({ where: { id: input.id } }),
      (teacher) => ({
        action: "teacher.deleted",
        category: ActivityCategory.TEACHERS,
        description: "Deleted a teacher account.",
        entityType: "Teacher",
        entityId: teacher.id,
      })
    );
    return { success: true };
  } catch (err) {
    console.error("deleteTeacher error:", err);
    return { success: false };
  }
}


//
// ---------------- STUDENT ----------------
//
export async function createStudent(data: CreateStudentSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = createStudentSchema.parse(data);
    const hashedPassword = await bcrypt.hash(input.password, 10);

    const result = await prisma.$transaction(async (transaction) => {
      const classGrade = await validateStudentClassGrade(
        transaction,
        input.classId,
        input.gradeId
      );
      if (!classGrade.valid) {
        return classGrade;
      }

      const student = await transaction.student.create({
        data: {
          admissionNumber: input.admissionNumber,
          surname: input.surname,
          phone: input.phone || null,
          address: input.address,
          img: input.img || null,
          bloodType: input.bloodType,
          sex: input.sex,
          birthday: new Date(input.birthday),
          grade: {
            connect: { id: input.gradeId },
          },
          class: {
            connect: {
              id_gradeId: {
                id: input.classId,
                gradeId: input.gradeId,
              },
            },
          },
          parents: {
            connect: input.parentIds.map((id) => ({ id })),
          },

          user: {
            create: {
              username: input.username,
              password: hashedPassword,
              name: input.name,
              email: input.email?.trim() || null,
              role: "STUDENT" as const,
            },
          },
        },
        select: { id: true },
      });
      const emailNotificationIds: string[] = [];
      if (input.parentIds.length > 0) {
        const linkedParents = await transaction.parent.findMany({
          where: { id: { in: input.parentIds } },
          select: {
            id: true,
            surname: true,
            user: { select: { name: true, email: true } },
          },
        });
        for (const parent of linkedParents) {
          if (!parent.user.email) {
            continue;
          }
          emailNotificationIds.push(
            await enqueueEmailNotification(
              transaction,
              buildParentStudentLinkedEmail({
                studentId: student.id,
                parentId: parent.id,
                email: parent.user.email,
                parentName: [parent.user.name, parent.surname]
                  .filter(Boolean)
                  .join(" "),
                studentName: [input.name, input.surname]
                  .filter(Boolean)
                  .join(" "),
              })
            )
          );
        }
      }
      await writeActivityLog(transaction, actor, {
        action: "admission.student.created",
        category: ActivityCategory.ADMISSIONS,
        description: "Created a student admission record.",
        entityType: "Student",
        entityId: student.id,
        metadata: { classId: input.classId, gradeId: input.gradeId },
      });
      return { valid: true as const, emailNotificationIds };
    });

    if (!result.valid) {
      return { success: false, error: result.error };
    }
    await Promise.all(
      result.emailNotificationIds.map(processEmailNotificationSafely)
    );
    return { success: true };
  } catch (err) {
    console.error("createStudent error:", err);
    return {
      success: false,
      error: "Unable to create student. Verify the details and try again.",
    };
  }
}

export async function updateStudent(data: UpdateStudentSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = updateStudentSchema.parse(data);
    const userUpdate = {
      username: input.username,
      name: input.name,
      email: input.email?.trim() || null,
      ...(input.password?.trim()
        ? { password: await bcrypt.hash(input.password, 10) }
        : {}),
    };

    const result = await prisma.$transaction(async (transaction) => {
      const classGrade = await validateStudentClassGrade(
        transaction,
        input.classId,
        input.gradeId
      );
      if (!classGrade.valid) {
        return classGrade;
      }

      const student = await transaction.student.findUnique({
        where: { id: input.id },
        select: { userId: true, parents: { select: { id: true } } },
      });
      if (!student) {
        return {
          valid: false as const,
          error: "The selected student was not found.",
        };
      }

      await transaction.student.update({
        where: { id: input.id },
        data: {
          admissionNumber: input.admissionNumber,
          surname: input.surname,
          phone: input.phone || null,
          address: input.address,
          img: input.img || null,
          bloodType: input.bloodType,
          sex: input.sex,
          birthday: new Date(input.birthday),
          gradeId: input.gradeId,
          classId: input.classId,
          parents: {
            set: input.parentIds.map((id) => ({ id })),
          },
        },
      });

      await transaction.user.update({
        where: { id: student.userId },
        data: userUpdate,
      });
      const newlyLinkedParentIds = input.parentIds.filter(
        (parentId) => !student.parents.some((parent) => parent.id === parentId)
      );
      const emailNotificationIds: string[] = [];
      if (newlyLinkedParentIds.length > 0) {
        const linkedParents = await transaction.parent.findMany({
          where: { id: { in: newlyLinkedParentIds } },
          select: {
            id: true,
            surname: true,
            user: { select: { name: true, email: true } },
          },
        });
        for (const parent of linkedParents) {
          if (!parent.user.email) {
            continue;
          }
          emailNotificationIds.push(
            await enqueueEmailNotification(
              transaction,
              buildParentStudentLinkedEmail({
                studentId: input.id,
                parentId: parent.id,
                email: parent.user.email,
                parentName: [parent.user.name, parent.surname]
                  .filter(Boolean)
                  .join(" "),
                studentName: [input.name, input.surname]
                  .filter(Boolean)
                  .join(" "),
              })
            )
          );
        }
      }
      await writeActivityLog(transaction, actor, {
        action: "student.profile.updated",
        category: ActivityCategory.STUDENTS,
        description: "Updated a student profile or class assignment.",
        entityType: "Student",
        entityId: input.id,
        metadata: { classId: input.classId, gradeId: input.gradeId },
      });
      return { valid: true as const, emailNotificationIds };
    });

    if (!result.valid) {
      return { success: false, error: result.error };
    }
    await Promise.all(
      result.emailNotificationIds.map(processEmailNotificationSafely)
    );
    return { success: true };
  } catch (err) {
    console.error("updateStudent error:", err);
    return {
      success: false,
      error: "Unable to update student. Verify the details and try again.",
    };
  }
}

export async function deleteStudent(data: DeleteStudentSchema) {
  const actor = await authorizeAction([UserRole.ADMIN]);
  if (!actor) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = deleteStudentSchema.parse(data);
    await auditedMutation(
      actor,
      (transaction) =>
        transaction.student.delete({ where: { id: input.id } }),
      (student) => ({
        action: "student.deleted",
        category: ActivityCategory.STUDENTS,
        description: "Deleted a student profile.",
        entityType: "Student",
        entityId: student.id,
      })
    );
    return { success: true };
  } catch (err) {
    console.error("deleteStudent error:", err);
    return { success: false };
  }
}

//
// ---------------- EXAM ----------------
//
export async function createExam(data: CreateExamSchema) {
  const account = await authorizeAction([UserRole.ADMIN, UserRole.TEACHER]);
  if (!account) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = createExamSchema.parse(data);
    if (account.role === UserRole.TEACHER) {
      await requireTeacherLessonAssignment(account.id, input.lessonId);
    }
    await auditedMutation(
      account,
      (transaction) => transaction.exam.create({ data: input }),
      (exam) => ({
        action: "assessment.exam.created",
        category: ActivityCategory.RESULTS,
        description: "Created an assessment.",
        entityType: "Exam",
        entityId: String(exam.id),
      })
    );
    return { success: true };
  } catch (err) {
    console.error("createExam error:", err);
    return { success: false };
  }
}

export async function updateExam(data: UpdateExamSchema) {
  const account = await authorizeAction([UserRole.ADMIN, UserRole.TEACHER]);
  if (!account) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = updateExamSchema.parse(data);
    if (account.role === UserRole.TEACHER) {
      const ownsExistingExam = await teacherCanManageExam(account.id, input.id);
      if (!ownsExistingExam) {
        return { success: false, error: "Not authorized." };
      }
      await requireTeacherLessonAssignment(account.id, input.lessonId);
    }
    await auditedMutation(
      account,
      (transaction) =>
        transaction.exam.update({
          where: { id: input.id },
          data: input,
        }),
      (exam) => ({
        action: "assessment.exam.updated",
        category: ActivityCategory.RESULTS,
        description: "Updated an assessment.",
        entityType: "Exam",
        entityId: String(exam.id),
      })
    );
    return { success: true };
  } catch (err) {
    console.error("updateExam error:", err);
    return { success: false };
  }
}

export async function deleteExam(data: DeleteExamSchema) {
  const account = await authorizeAction([UserRole.ADMIN, UserRole.TEACHER]);
  if (!account) {
    return { success: false, error: "Not authorized." };
  }

  try {
    const input = deleteExamSchema.parse(data);
    if (
      account.role === UserRole.TEACHER &&
      !(await teacherCanManageExam(account.id, input.id))
    ) {
      return { success: false, error: "Not authorized." };
    }
    await auditedMutation(
      account,
      (transaction) =>
        transaction.exam.delete({ where: { id: input.id } }),
      (exam) => ({
        action: "assessment.exam.deleted",
        category: ActivityCategory.RESULTS,
        description: "Deleted an assessment.",
        entityType: "Exam",
        entityId: String(exam.id),
      })
    );
    return { success: true };
  } catch (err) {
    console.error("deleteExam error:", err);
    return { success: false };
  }
}
