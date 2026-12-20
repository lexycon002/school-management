import { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import GradeManagementManager from "@/components/admin/GradeManagementManager";
import { getActiveAccount } from "@/lib/authorization";
import { studentRegistrationGradeLevels } from "@/lib/studentRegistrationGrades";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function GradeManagementPage() {
  const account = await getActiveAccount();
  if (!account) {
    redirect("/sign-in");
  }
  if (account.role !== UserRole.ADMIN) {
    redirect(`/dashboard/${account.role.toLowerCase()}`);
  }

  try {
    const grades = await prisma.grade.findMany({
      where: { level: { in: studentRegistrationGradeLevels } },
      orderBy: { level: "asc" },
      include: {
        classes: {
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            isActive: true,
            _count: { select: { students: true } },
          },
        },
        _count: { select: { classes: true, students: true } },
      },
    });

    return <GradeManagementManager grades={grades} />;
  } catch (error) {
    console.error("Grade management could not be loaded", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return (
      <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900" role="alert">
        Grade management is temporarily unavailable. Please try again later.
      </div>
    );
  }
}
