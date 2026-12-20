import { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import AcademicConfigurationManager from "@/components/admin/AcademicConfigurationManager";
import { getActiveAccount } from "@/lib/authorization";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

function toDateInput(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export default async function AcademicConfigurationPage() {
  const account = await getActiveAccount();
  if (!account) {
    redirect("/sign-in");
  }
  if (account.role !== UserRole.ADMIN) {
    redirect(`/dashboard/${account.role.toLowerCase()}`);
  }

  try {
    const records = await prisma.academicSession.findMany({
      orderBy: [{ startDate: "desc" }, { name: "desc" }],
      include: {
        terms: {
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            startDate: true,
            endDate: true,
            isActive: true,
          },
        },
      },
    });

    return (
      <AcademicConfigurationManager
        sessions={records.map((session) => ({
          id: session.id,
          name: session.name,
          startDate: toDateInput(session.startDate),
          endDate: toDateInput(session.endDate),
          isActive: session.isActive,
          terms: session.terms.map((term) => ({
            ...term,
            startDate: toDateInput(term.startDate),
            endDate: toDateInput(term.endDate),
          })),
        }))}
      />
    );
  } catch (error) {
    console.error("Academic configuration could not be loaded", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return (
      <div className="p-6 sm:p-8">
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
        >
          Academic configuration is temporarily unavailable. Please try again
          later or contact your system administrator.
        </div>
      </div>
    );
  }
}
