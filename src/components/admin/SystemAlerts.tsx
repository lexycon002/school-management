import Link from "next/link";
import { AlertCircle, ArrowUpRight, CheckCircle2 } from "lucide-react";

type SystemAlertsProps = {
  pendingStudents: number;
  pendingTeachers: number;
  pendingParents: number;
};

export default function SystemAlerts({
  pendingStudents,
  pendingTeachers,
  pendingParents,
}: SystemAlertsProps) {
  const alerts = [
    {
      label: "Pending student applications",
      count: pendingStudents,
      href: "/dashboard/admin/student-applications",
    },
    {
      label: "Pending teacher applications",
      count: pendingTeachers,
      href: "/dashboard/admin/teacher-applications",
    },
    {
      label: "Parent registrations awaiting review",
      count: pendingParents,
      href: "/dashboard/admin/parent-registrations",
    },
  ].filter((alert) => alert.count > 0);

  return (
    <section
      aria-labelledby="system-alerts-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="system-alerts-heading" className="text-lg font-semibold text-slate-900">
            System alerts
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Application items that need review.
          </p>
        </div>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <AlertCircle aria-hidden="true" size={20} />
        </span>
      </div>

      {alerts.length > 0 ? (
        <ul className="mt-5 space-y-3">
          {alerts.map((alert) => (
            <li key={alert.href}>
              <Link
                href={alert.href}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 transition hover:border-sky-200 hover:bg-sky-50"
              >
                <span className="text-sm font-medium text-slate-700">{alert.label}</span>
                <span className="flex items-center gap-2">
                  <span className="min-w-8 rounded-full bg-amber-100 px-2 py-1 text-center text-xs font-semibold text-amber-800">
                    {alert.count}
                  </span>
                  <ArrowUpRight aria-hidden="true" size={15} className="text-slate-400" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-5 flex items-center gap-3 rounded-xl bg-teal-50 px-4 py-4 text-sm text-teal-800">
          <CheckCircle2 aria-hidden="true" size={19} />
          <span>No pending applications need review.</span>
        </div>
      )}
    </section>
  );
}
