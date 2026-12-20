import { Prisma, UserRole } from "@prisma/client";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import prisma from "@/lib/prisma";

export class AccessDeniedError extends Error {
  constructor(readonly status: 401 | 403) {
    super(status === 401 ? "Authentication required" : "Authorization required");
    this.name = "AccessDeniedError";
  }
}

export type ActiveAccount = {
  id: string;
  role: UserRole;
};

export async function getActiveAccount(): Promise<ActiveAccount | null> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  const sessionRole = session?.user?.role?.toLowerCase();

  if (!userId || !sessionRole) {
    return null;
  }

  const account = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true, applicationStatus: true },
  });

  if (
    !account ||
    !account.isActive ||
    account.applicationStatus !== "APPROVED" ||
    account.role.toLowerCase() !== sessionRole
  ) {
    return null;
  }

  return { id: account.id, role: account.role };
}

export async function requireActiveAccount(
  allowedRoles?: readonly UserRole[]
): Promise<ActiveAccount> {
  const account = await getActiveAccount();

  if (!account) {
    throw new AccessDeniedError(401);
  }

  if (allowedRoles && !allowedRoles.includes(account.role)) {
    throw new AccessDeniedError(403);
  }

  return account;
}

export function teacherAssignedClassScope(
  userId: string
): Prisma.ClassWhereInput {
  return {
    OR: [
      { supervisor: { is: { userId } } },
      { lessons: { some: { teacher: { userId } } } },
    ],
  };
}

export async function requireTeacherLessonAssignment(
  teacherUserId: string,
  lessonId: number
): Promise<void> {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      teacher: { userId: teacherUserId },
    },
    select: { id: true },
  });

  if (!lesson) {
    throw new AccessDeniedError(403);
  }
}

export async function requireStudentRecordAccess(
  studentId: string
): Promise<ActiveAccount> {
  const account = await requireActiveAccount();
  const where: Prisma.StudentWhereInput = { id: studentId };

  switch (account.role) {
    case UserRole.STUDENT:
      where.userId = account.id;
      break;
    case UserRole.TEACHER:
      where.class = teacherAssignedClassScope(account.id);
      where.user = { isActive: true, applicationStatus: "APPROVED" };
      break;
    case UserRole.PARENT:
      where.parents = { some: { userId: account.id } };
      where.user = { isActive: true, applicationStatus: "APPROVED" };
      break;
  }

  const student = await prisma.student.findFirst({
    where,
    select: { id: true },
  });

  if (!student) {
    throw new AccessDeniedError(403);
  }

  return account;
}
