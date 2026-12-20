import { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import StudentPlacementBaselineManager from "@/components/admin/StudentPlacementBaselineManager";
import { getActiveAccount } from "@/lib/authorization";
import {
  getStudentPlacementBaselineCandidates,
  getStudentPlacementBaselinePageData,
  getStudentPlacementBaselineReport,
} from "@/lib/studentPlacementService";

export const dynamic = "force-dynamic";

export default async function StudentPlacementBaselinePage() {
  const account = await getActiveAccount();
  if (!account) {
    redirect("/sign-in");
  }
  if (account.role !== UserRole.ADMIN) {
    redirect(`/dashboard/${account.role.toLowerCase()}`);
  }

  const { management, selectors } = await getStudentPlacementBaselinePageData();
  const initialRun =
    management.runs.find(
      (run) => run.academicSessionId === management.activeSession?.id
    ) ?? management.runs[0];
  const initialReport = initialRun
    ? await getStudentPlacementBaselineReport(initialRun.id)
    : null;
  const initialCandidates = initialRun
    ? await getStudentPlacementBaselineCandidates({ runId: initialRun.id })
    : null;

  return (
    <StudentPlacementBaselineManager
      initialManagement={management}
      selectors={selectors}
      initialReport={initialReport}
      initialCandidates={initialCandidates}
    />
  );
}
