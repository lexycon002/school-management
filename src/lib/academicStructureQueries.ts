import { UserRole } from "@prisma/client";
import prisma from "./prisma";
import { studentRegistrationGradeLevels } from "./studentRegistrationGrades";

export async function getClassCreationOptions() {
  const [grades, teachers] = await Promise.all([
    prisma.grade.findMany({
      where: {
        level: { in: studentRegistrationGradeLevels },
      },
      orderBy: { level: "asc" },
      select: { id: true, level: true, displayName: true, isActive: true },
    }),
    prisma.teacher.findMany({
      where: {
        user: {
          is: {
            role: UserRole.TEACHER,
            isActive: true,
            applicationStatus: "APPROVED",
          },
        },
      },
      orderBy: [{ surname: "asc" }, { id: "asc" }],
      select: {
        id: true,
        surname: true,
        user: { select: { name: true } },
      },
    }),
  ]);

  return {
    grades,
    teachers: teachers.map((teacher) => ({
      id: teacher.id,
      name: [teacher.user.name, teacher.surname].filter(Boolean).join(" "),
    })),
  };
}
