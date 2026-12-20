import prisma from "@/lib/prisma";
import {
  studentRegistrationGradeLevels,
  toStudentRegistrationGradeOptions,
} from "@/lib/studentRegistrationGrades";
import StudentRegistrationForm from "./StudentRegistrationForm";

export const dynamic = "force-dynamic";

export default async function StudentRegistrationPage() {
  const grades = await prisma.grade.findMany({
    where: {
      isActive: true,
      level: { in: studentRegistrationGradeLevels },
    },
    orderBy: { level: "asc" },
    select: { id: true, level: true },
  });

  return (
    <StudentRegistrationForm
      grades={toStudentRegistrationGradeOptions(grades)}
    />
  );
}
