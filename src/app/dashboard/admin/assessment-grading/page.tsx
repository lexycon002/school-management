import { UserRole } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import AssessmentGradingManager from "@/components/admin/AssessmentGradingManager";
import { getActiveAccount } from "@/lib/authorization";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function AssessmentGradingPage() {
  const account = await getActiveAccount();
  if (!account) {
    redirect("/sign-in");
  }
  if (account.role !== UserRole.ADMIN) {
    redirect(`/dashboard/${account.role.toLowerCase()}`);
  }

  try {
    const [scaleRows, sessions] = await Promise.all([
      prisma.assessmentGradingScale.findMany({
        orderBy: [{ name: "asc" }],
        include: {
          bands: {
            orderBy: [{ minimumScore: "asc" }, { code: "asc" }],
            include: { _count: { select: { results: true } } },
          },
          _count: { select: { results: true } },
        },
      }),
      prisma.academicSession.findMany({
        orderBy: [{ startDate: "desc" }, { name: "desc" }],
        select: { id: true, name: true, gradingScaleId: true },
      }),
    ]);

    const scales = scaleRows.map((scale) => ({
      id: scale.id,
      name: scale.name,
      maximumScore: Number(scale.maximumScore),
      isActive: scale.isActive,
      _count: scale._count,
      bands: scale.bands.map((band) => ({
        id: band.id,
        minimumScore: Number(band.minimumScore),
        maximumScore: Number(band.maximumScore),
        code: band.code,
        interpretation: band.interpretation,
        resultCount: band._count.results,
      })),
    }));

    return (
      <AssessmentGradingManager
        scales={scales}
        sessions={sessions}
      />
    );
  } catch (error) {
    console.error("Assessment grading configuration could not be loaded", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });

    return (
      <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900" role="alert">
        Assessment grading configuration is temporarily unavailable. Please try again later.
        <Link
          href="/dashboard/admin/academic-configuration"
          className="ml-1 font-semibold underline"
        >
          Return to Academic Configuration.
        </Link>
      </div>
    );
  }
}
