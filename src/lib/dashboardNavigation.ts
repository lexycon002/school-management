import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Award,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Mail,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MessageSquare,
  School,
  Settings,
  ShieldCheck,
  User,
  UserCog,
  Users,
  WalletCards,
} from "lucide-react";

export type DashboardRole = "admin" | "teacher" | "student" | "parent";

export type AdminReviewCounts = {
  students: number;
  teachers: number;
  parents: number;
};

export type DashboardNavigationItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  roles: readonly DashboardRole[];
  href?: string;
  action?: "logout";
  unavailable?: string;
};

export type DashboardNavigationGroup = {
  label: string;
  items: DashboardNavigationItem[];
};

const allRoles: readonly DashboardRole[] = [
  "admin",
  "teacher",
  "student",
  "parent",
];
const adminOnly: readonly DashboardRole[] = ["admin"];
const teachingStaff: readonly DashboardRole[] = ["admin", "teacher"];
const academicUsers: readonly DashboardRole[] = [
  "admin",
  "teacher",
  "student",
  "parent",
];

export const dashboardNavigationGroups: DashboardNavigationGroup[] = [
  {
    label: "Overview",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        roles: allRoles,
        href: "/dashboard/admin",
      },
    ],
  },
  {
    label: "People Management",
    items: [
      {
        id: "students",
        label: "Students",
        icon: GraduationCap,
        href: "/dashboard/list/students",
        roles: teachingStaff,
      },
      {
        id: "teachers",
        label: "Teachers",
        icon: Users,
        href: "/dashboard/list/teachers",
        roles: teachingStaff,
      },
      {
        id: "parents",
        label: "Parents",
        icon: User,
        href: "/dashboard/list/parents",
        roles: adminOnly,
      },
    ],
  },
  {
    label: "Academics",
    items: [
      {
        id: "grades",
        label: "Grades",
        icon: GraduationCap,
        roles: adminOnly,
        href: "/dashboard/list/grades",
      },
      {
        id: "academic-configuration",
        label: "Academic Configuration",
        icon: CalendarDays,
        href: "/dashboard/admin/academic-configuration",
        roles: adminOnly,
      },
      {
        id: "assessment-grading",
        label: "Assessment Grading",
        icon: Award,
        href: "/dashboard/admin/assessment-grading",
        roles: adminOnly,
      },
      {
        id: "student-placement-baseline",
        label: "Student Placement Baseline",
        icon: ClipboardCheck,
        href: "/dashboard/admin/student-placement/baseline",
        roles: adminOnly,
      },
      {
        id: "classes",
        label: "Classes & Sections",
        icon: School,
        href: "/dashboard/list/classes",
        roles: teachingStaff,
      },
      {
        id: "subjects",
        label: "Subjects",
        icon: BookOpen,
        href: "/dashboard/list/subjects",
        roles: adminOnly,
      },
      {
        id: "lessons",
        label: "Lessons",
        icon: CalendarDays,
        href: "/dashboard/list/lessons",
        roles: teachingStaff,
      },
      {
        id: "timetable",
        label: "Timetable",
        icon: CalendarDays,
        roles: adminOnly,
        unavailable: "No timetable page is implemented yet.",
      },
    ],
  },
  {
    label: "Assessments",
    items: [
      {
        id: "exams",
        label: "Exams",
        icon: ClipboardCheck,
        href: "/dashboard/list/exams",
        roles: academicUsers,
      },
      {
        id: "assignments",
        label: "Assignments",
        icon: FileText,
        href: "/dashboard/list/assignments",
        roles: academicUsers,
      },
      {
        id: "results",
        label: "Results",
        icon: Activity,
        href: "/dashboard/list/results",
        roles: academicUsers,
      },
    ],
  },
  {
    label: "School Operations",
    items: [
      {
        id: "attendance",
        label: "Attendance",
        icon: ClipboardCheck,
        roles: academicUsers,
        unavailable: "Attendance records exist, but no attendance management page is implemented yet.",
      },
      {
        id: "events",
        label: "Events",
        icon: CalendarDays,
        href: "/dashboard/list/events",
        roles: academicUsers,
      },
      {
        id: "messages",
        label: "Messages",
        icon: MessageSquare,
        roles: academicUsers,
        unavailable: "No messages page is implemented yet.",
      },
      {
        id: "announcements",
        label: "Announcements",
        icon: Megaphone,
        href: "/dashboard/list/announcements",
        roles: academicUsers,
      },
    ],
  },
  {
    label: "Finance",
    items: [
      {
        id: "finance",
        label: "Fees and Finance",
        icon: WalletCards,
        roles: adminOnly,
        unavailable: "No finance management page or finance data source is implemented yet.",
      },
    ],
  },
  {
    label: "Applications",
    items: [
      {
        id: "student-applications",
        label: "Student Verification",
        icon: GraduationCap,
        href: "/dashboard/admin/student-applications",
        roles: adminOnly,
      },
      {
        id: "teacher-applications",
        label: "Teacher Verification",
        icon: Users,
        href: "/dashboard/admin/teacher-applications",
        roles: adminOnly,
      },
      {
        id: "parent-registrations",
        label: "Parent Registrations",
        icon: UserCog,
        href: "/dashboard/admin/parent-registrations",
        roles: adminOnly,
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        id: "user-management",
        label: "User Management",
        icon: Users,
        roles: adminOnly,
        unavailable: "No user management page is implemented yet.",
      },
      {
        id: "roles",
        label: "Roles and Permissions",
        icon: ShieldCheck,
        roles: adminOnly,
        unavailable: "No roles and permissions page is implemented yet.",
      },
      {
        id: "system-logs",
        label: "Activity Centre",
        icon: Activity,
        roles: adminOnly,
        href: "/dashboard/admin/activity-centre",
      },
      {
        id: "email-notifications",
        label: "Email Notifications",
        icon: Mail,
        roles: adminOnly,
        href: "/dashboard/admin/email-notifications",
      },
      {
        id: "settings",
        label: "Settings",
        icon: Settings,
        roles: allRoles,
        unavailable: "No settings page is implemented yet.",
      },
      {
        id: "profile",
        label: "Profile",
        icon: User,
        roles: allRoles,
        unavailable: "No profile page is implemented yet.",
      },
      {
        id: "logout",
        label: "Logout",
        icon: LogOut,
        roles: allRoles,
        action: "logout",
      },
    ],
  },
];

export function getDashboardNavigationHref(
  item: DashboardNavigationItem,
  role: DashboardRole
) {
  return item.id === "dashboard" ? `/dashboard/${role}` : item.href;
}

export function isDashboardRole(role: string | null | undefined): role is DashboardRole {
  return role === "admin" || role === "teacher" || role === "student" || role === "parent";
}
