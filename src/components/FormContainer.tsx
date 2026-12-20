
import prisma from "@/lib/prisma";
import FormModal from "./FormModal";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";
import type { FormRecordData, FormRelatedData } from "./forms/formTypes";
import { studentRegistrationGradeLevels } from "@/lib/studentRegistrationGrades";

export type FormContainerProps = {
  table:
    | "teacher"
    | "student"
    | "parent"
    | "subject"
    | "class"
    | "lesson"
    | "exam"
    | "assignment"
    | "result"
    | "attendance"
    | "event"
    | "announcement";
  type: "create" | "update" | "delete";
  data?: FormRecordData;
  id?: number | string;
};

const FormContainer = async ({
  table,
  type,
  data,
  id,
}: FormContainerProps) => {
  let relatedData: FormRelatedData = {};

  const session = await getServerSession(authOptions);
  const currentUserId = session?.user?.id;
  const role = session?.user?.role;

  if (type !== "delete") {
    switch (table) {
      case "subject": {
        const teachers = await prisma.teacher.findMany({
          select: {
            id: true,
            surname: true,
            user: { select: { name: true } },
          },
        });

        relatedData = {
          teachers: teachers.map((teacher) => ({
            id: teacher.id,
            name: [teacher.user.name, teacher.surname].filter(Boolean).join(" "),
          })),
        };
        break;
      }

      case "class": {
        const currentSupervisorId =
          type === "update" && data && "supervisorId" in data
            ? data.supervisorId
            : undefined;
        const [grades, teachers] = await Promise.all([
          prisma.grade.findMany({
            where: { level: { in: studentRegistrationGradeLevels } },
            select: { id: true, level: true, displayName: true, isActive: true },
            orderBy: { level: "asc" },
          }),
          prisma.teacher.findMany({
            where: {
              OR: [
                {
                  user: {
                    is: {
                      role: "TEACHER",
                      isActive: true,
                      applicationStatus: "APPROVED",
                    },
                  },
                },
                ...(currentSupervisorId ? [{ id: currentSupervisorId }] : []),
              ],
            },
            select: {
              id: true,
              surname: true,
              user: {
                select: {
                  name: true,
                  isActive: true,
                  applicationStatus: true,
                },
              },
            },
          }),
        ]);

        relatedData = {
          grades,
          teachers: teachers.map((teacher) => {
            const name = [teacher.user.name, teacher.surname]
              .filter(Boolean)
              .join(" ");
            const isAvailable =
              teacher.user.isActive &&
              teacher.user.applicationStatus === "APPROVED";
            return {
              id: teacher.id,
              name: isAvailable ? name : `${name} (currently inactive)`,
            };
          }),
        };
        break;
      }

      case "teacher": {
        relatedData = {
          subjects: await prisma.subject.findMany({
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          }),
        };
        break;
      }

      case "student": {
        const [grades, classes, parents] = await Promise.all([
          prisma.grade.findMany({
            select: { id: true, level: true },
            orderBy: { level: "asc" },
          }),
          prisma.class.findMany({
            include: {
              _count: { select: { students: true } },
            },
            orderBy: { name: "asc" },
          }),
          prisma.parent.findMany({
            select: {
              id: true,
              surname: true,
              user: { select: { name: true } },
            },
            orderBy: { surname: "asc" },
          }),
        ]);

        relatedData = {
          grades,
          classes,
          parents: parents.map((parent) => ({
            id: parent.id,
            name: `${parent.user.name} ${parent.surname}`,
          })),
        };
        break;
      }

      case "exam": {
        const lessons = await prisma.lesson.findMany({
          where:
            role === "teacher" && currentUserId
              ? {
                  teacher: {
                    is: { userId: currentUserId },
                  },
                }
              : {},
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        });

        relatedData = { lessons };
        break;
      }

      default:
        break;
    }
  }

  return (
    <div>
      <FormModal
        table={table}
        type={type}
        data={data}
        id={id}
        relatedData={relatedData}
      />
    </div>
  );
};

export default FormContainer;
