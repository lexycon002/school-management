import { getActiveAccount } from "@/lib/authorization";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { routeAccessMap } from "@/lib/settings";
import { ApplicationStatus, ParentRegistrationStatus, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import DashboardShell from "@/components/DashboardShell";
import {
  isDashboardRole,
  type AdminReviewCounts,
} from "@/lib/dashboardNavigation";


// Dashboard layout component
export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const account = await getActiveAccount();
  if (!account) {
    redirect("/sign-in");
  }

  const pathname = (await headers()).get("x-dashboard-path");
  if (!pathname) {
    redirect("/sign-in");
  }

  const role = account.role.toLowerCase();
  if (!isDashboardRole(role)) {
    redirect("/sign-in");
  }

  let matchedRoute = false;

  for (const [pattern, allowedRoles] of Object.entries(routeAccessMap)) {
    if (new RegExp(`^/dashboard${pattern}$`).test(pathname)) {
      matchedRoute = true;
      if (!allowedRoles.includes(role)) {
        redirect(`/dashboard/${role}`);
      }
      break;
    }
  }

  const ownDashboard = `/dashboard/${role}`;
  if (
    !matchedRoute &&
    pathname !== ownDashboard &&
    !pathname.startsWith(`${ownDashboard}/`)
  ) {
    redirect(ownDashboard);
  }

  let pendingReviewCounts: AdminReviewCounts | null = null;
  if (account.role === UserRole.ADMIN) {
    const [students, teachers, parents] = await Promise.all([
      prisma.user.count({
        where: {
          role: UserRole.STUDENT,
          applicationStatus: ApplicationStatus.PENDING,
          isActive: false,
        },
      }),
      prisma.user.count({
        where: {
          role: UserRole.TEACHER,
          applicationStatus: ApplicationStatus.PENDING,
          isActive: false,
        },
      }),
      prisma.parentRegistrationRequest.count({
        where: { status: ParentRegistrationStatus.PENDING_REVIEW },
      }),
    ]);
    pendingReviewCounts = { students, teachers, parents };
  }

  return (
    <DashboardShell role={role} pendingReviewCounts={pendingReviewCounts}>
      {children}
    </DashboardShell>
  );
}
