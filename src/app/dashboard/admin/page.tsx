import {
  ApplicationStatus,
  ParentRegistrationStatus,
  UserRole,
} from "@prisma/client";
import {
  BookOpenCheck,
  GraduationCap,
  School,
  UserRound,
  UserRoundCheck,
  Users,
} from "lucide-react";
import Announcements from "@/components/Announcements";
import AttendanceChartContainer from "@/components/AttendanceChartContainer";
import CountChartContainer from "@/components/CountChartContainer";
import EventCalendarContainer from "@/components/EventCalendarContainer";
import AdminSummaryCard from "@/components/admin/AdminSummaryCard";
import { FinanceModulePlaceholder } from "@/components/admin/DashboardPlaceholders";
import RecentActivityWidget from "@/components/admin/RecentActivityWidget";
import MasterControlPanel from "@/components/admin/MasterControlPanel";
import SystemAlerts from "@/components/admin/SystemAlerts";
import { getRecentActivities } from "@/lib/activityCentreService";
import type { ActivityItem } from "@/lib/activityCentreService";
import prisma from "@/lib/prisma";
import { getActiveAccount } from "@/lib/authorization";

interface PageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

const AdminPage = async ({ searchParams }: PageProps) => {
  const account = await getActiveAccount();
  if (!account || account.role !== UserRole.ADMIN) {
    return <div className="p-6 text-sm font-medium text-rose-700">Unauthorized</div>;
  }

  let recentActivities: ActivityItem[] = [];
  let recentActivityError: string | null = null;
  try {
    recentActivities = await getRecentActivities();
  } catch (error) {
    console.error("Admin dashboard recent activity could not be loaded", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    recentActivityError =
      "Activity history is unavailable. Verify that the Activity Centre migration is deployed.";
  }

  const [
    students,
    teachers,
    parents,
    classes,
    pendingStudents,
    pendingTeachers,
    pendingParents,
  ] = await Promise.all([
    prisma.student.count({
      where: {
        user: { isActive: true, applicationStatus: ApplicationStatus.APPROVED },
      },
    }),
    prisma.teacher.count({
      where: {
        user: { isActive: true, applicationStatus: ApplicationStatus.APPROVED },
      },
    }),
    prisma.parent.count({
      where: {
        user: { isActive: true, applicationStatus: ApplicationStatus.APPROVED },
      },
    }),
    prisma.class.count(),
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

  const params = (await searchParams) ?? {};
  const dateParam = Array.isArray(params.date) ? params.date[0] : params.date;
  const eventSearchParams = dateParam ? { date: dateParam } : {};

  return (
    <div className="space-y-8 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-sky-700">Administration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Admin dashboard
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            A live overview of school records and applications awaiting review.
          </p>
        </div>
        <p className="text-sm text-slate-500">
          {new Intl.DateTimeFormat("en", { dateStyle: "full" }).format(new Date())}
        </p>
      </header>

      <section
        aria-label="School summary"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6"
      >
        <AdminSummaryCard
          label="Total Students"
          value={students}
          detail="Active, approved students"
          href="/dashboard/list/students"
          icon={GraduationCap}
          accent="blue"
        />
        <AdminSummaryCard
          label="Total Teachers"
          value={teachers}
          detail="Active, approved teachers"
          href="/dashboard/list/teachers"
          icon={Users}
          accent="teal"
        />
        <AdminSummaryCard
          label="Total Parents"
          value={parents}
          detail="Active, approved parents"
          href="/dashboard/list/parents"
          icon={UserRound}
          accent="violet"
        />
        <AdminSummaryCard
          label="Total Classes"
          value={classes}
          detail="Configured classes"
          href="/dashboard/list/classes"
          icon={School}
          accent="amber"
        />
        <AdminSummaryCard
          label="Pending Students"
          value={pendingStudents}
          detail="Applications awaiting review"
          href="/dashboard/admin/student-applications"
          icon={UserRoundCheck}
          accent="orange"
          pending
        />
        <AdminSummaryCard
          label="Pending Teachers"
          value={pendingTeachers}
          detail="Applications awaiting review"
          href="/dashboard/admin/teacher-applications"
          icon={BookOpenCheck}
          accent="rose"
          pending
        />
      </section>

      <MasterControlPanel />

      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(20rem,0.8fr)]">
        <AttendanceChartContainer />
        <SystemAlerts
          pendingStudents={pendingStudents}
          pendingTeachers={pendingTeachers}
          pendingParents={pendingParents}
        />
      </section>

      <section className="grid items-stretch gap-5 lg:grid-cols-2 lg:auto-rows-fr">
        <RecentActivityWidget
          initialItems={recentActivities}
          initialError={recentActivityError}
        />
        <FinanceModulePlaceholder />
        <CountChartContainer />
        <EventCalendarContainer searchParams={eventSearchParams} />
      </section>

      <Announcements />
    </div>
  );
};

export default AdminPage;
