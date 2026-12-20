import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  GraduationCap,
  School,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";

const actions = [
  {
    title: "Student Management",
    description: "Browse and manage student records.",
    href: "/dashboard/list/students",
    icon: GraduationCap,
    available: true,
  },
  {
    title: "Teacher Management",
    description: "Browse teacher profiles and assignments.",
    href: "/dashboard/list/teachers",
    icon: Users,
    available: true,
  },
  {
    title: "User Roles and Permissions",
    description: "A dedicated management page is not implemented.",
    icon: ShieldCheck,
    available: false,
  },
  {
    title: "Class and Section Management",
    description: "Manage existing class records.",
    href: "/dashboard/list/classes",
    icon: School,
    available: true,
  },
  {
    title: "Subject Management",
    description: "Manage subjects in the school.",
    href: "/dashboard/list/subjects",
    icon: BookOpen,
    available: true,
  },
  {
    title: "Application Reviews",
    description: "Open student verification; other review queues are in navigation.",
    href: "/dashboard/admin/student-applications",
    icon: UserCheck,
    available: true,
  },
];

export default function MasterControlPanel() {
  return (
    <section aria-labelledby="master-control-heading" className="space-y-4">
      <div>
        <h2 id="master-control-heading" className="text-lg font-semibold text-slate-900">
          Master control panel
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Shortcuts to existing administrative tools.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {actions.map(({ title, description, href, icon: Icon, available }) => {
          const content = (
            <>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <Icon aria-hidden="true" size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  {title}
                  {available && <ArrowUpRight aria-hidden="true" size={14} className="text-slate-400" />}
                </span>
                <span className="mt-1 block text-xs leading-5 text-slate-500">
                  {description}
                </span>
                {!available && (
                  <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                    Not implemented
                  </span>
                )}
              </span>
            </>
          );

          return available && href ? (
            <Link
              key={title}
              href={href}
              className="flex min-h-28 items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-sky-200 hover:shadow-md"
            >
              {content}
            </Link>
          ) : (
            <div
              key={title}
              aria-disabled="true"
              className="flex min-h-28 items-start gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4"
            >
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}
