import { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import { requireActiveAccount } from "@/lib/authorization";
import {
  listStudentVerificationPage,
  type StudentVerificationPageData,
} from "@/lib/applicationActions";
import StudentApplicationReview from "./StudentApplicationReview";

export default async function StudentApplicationsPage() {
  try {
    await requireActiveAccount([UserRole.ADMIN]);
  } catch {
    redirect("/sign-in");
  }

  const result = await listStudentVerificationPage({
    page: 1,
    search: "",
    status: "PENDING",
  });
  const initialData: StudentVerificationPageData | null = result.success
    ? result.data
    : null;

  return (
    <StudentApplicationReview
      initialData={initialData}
      initialError={result.success ? "" : result.error}
    />
  );
}
