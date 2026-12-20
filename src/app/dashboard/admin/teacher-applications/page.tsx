import { ApplicationStatus, UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import { requireActiveAccount } from "@/lib/authorization";
import { listApplicationHistory } from "@/lib/applicationActions";
import TeacherApplicationReview from "./TeacherApplicationReview";

export default async function TeacherApplicationsPage() {
  try {
    await requireActiveAccount([UserRole.ADMIN]);
  } catch {
    redirect("/sign-in");
  }

  const [pending, history] = await Promise.all([
    listApplicationHistory(UserRole.TEACHER, [ApplicationStatus.PENDING]),
    listApplicationHistory(UserRole.TEACHER, [ApplicationStatus.APPROVED, ApplicationStatus.REJECTED]),
  ]);
  return <TeacherApplicationReview pending={pending} history={history} />;
}
