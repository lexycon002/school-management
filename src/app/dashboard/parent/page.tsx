
import Announcements from "@/components/Announcements";
import BigCalendarContainer from "@/components/BigCalendarContainer";
import prisma from "@/lib/prisma";
import { getSchoolGradeLabel } from "@/lib/studentRegistrationGrades";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/authOptions";

const ParentPage = async () => {
  const session = await getServerSession(authOptions);
  const currentUserId = session?.user?.id;

  if (!currentUserId || session?.user?.role !== "parent") {
    return <p className="p-4">Not authorized.</p>;
  }

  const students = await prisma.student.findMany({
    where: {
      parents: {
        some: {
          userId: currentUserId,
        },
      },
      user: { isActive: true, applicationStatus: "APPROVED" },
    },
    include: {
      user: {
        select: {
          name: true,
        },
      },
      grade: {
        select: { level: true },
      },
    },
  });

  return (
    <div className="flex-1 p-4 flex gap-4 flex-col xl:flex-row">
      {/* LEFT */}
      <div className="w-full xl:w-2/3 flex flex-col gap-4">
        {students.map((student) => (
          <div className="w-full" key={student.id}>
            <div className="h-full bg-white p-4 rounded-md">
              <h1 className="text-xl font-semibold">
                Schedule ({student.user.name} {student.otherName ?? ""} {student.surname})
              </h1>

              {student.classId !== null ? (
                <BigCalendarContainer type="classId" id={student.classId} />
              ) : (
                <p className="text-sm text-gray-600">
                  Class allocation is pending for{" "}
                  {getSchoolGradeLabel(student.grade.level) ??
                    `Unsupported level ${student.grade.level}`}.
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* RIGHT */}
      <div className="w-full xl:w-1/3 flex flex-col gap-8">
        <Announcements />
      </div>
    </div>
  );
};

export default ParentPage;
