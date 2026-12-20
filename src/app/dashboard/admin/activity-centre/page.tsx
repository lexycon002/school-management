import { UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import ActivityCentreManager from "@/components/admin/ActivityCentreManager";
import { getActiveAccount } from "@/lib/authorization";
import { DEFAULT_ACTIVITY_CENTRE_FILTERS } from "@/lib/activityCentreRules";
import { getActivityCentreData } from "@/lib/activityCentreService";

export const dynamic = "force-dynamic";

export default async function ActivityCentrePage() {
  const account = await getActiveAccount();
  if (!account) {
    redirect("/sign-in");
  }
  if (account.role !== UserRole.ADMIN) {
    redirect(`/dashboard/${account.role.toLowerCase()}`);
  }

  try {
    const initialData = await getActivityCentreData(
      DEFAULT_ACTIVITY_CENTRE_FILTERS
    );
    return (
      <ActivityCentreManager
        initialData={initialData}
        initialFilters={DEFAULT_ACTIVITY_CENTRE_FILTERS}
      />
    );
  } catch (error) {
    console.error("Activity Centre could not be loaded", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return (
      <div className="p-6 sm:p-8">
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
        >
          Activity Centre is temporarily unavailable. Verify that the Activity
          Centre migration is deployed, then refresh this page.
        </div>
      </div>
    );
  }
}
