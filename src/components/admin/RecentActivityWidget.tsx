"use client";

import { Activity, ArrowRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActivityCategory } from "@prisma/client";
import { loadRecentActivityAction } from "@/lib/activityCentreActions";
import type { ActivityItem } from "@/lib/activityCentreService";

const categoryLabels: Record<ActivityCategory, string> = {
  AUTHENTICATION: "Authentication",
  USER_MANAGEMENT: "User management",
  ADMISSIONS: "Admissions",
  STUDENTS: "Students",
  TEACHERS: "Teachers",
  ACADEMIC: "Academics",
  ATTENDANCE: "Attendance",
  RESULTS: "Results",
  ASSIGNMENTS: "Assignments",
  TIMETABLE: "Timetable",
  ANNOUNCEMENTS: "Announcements",
  PARENT_COMMUNICATION: "Parent communication",
  SYSTEM: "System",
};

function activityTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function RecentActivityWidget({
  initialItems,
  initialError = null,
}: {
  initialItems: ActivityItem[];
  initialError?: string | null;
}) {
  const [items, setItems] = useState(initialItems);
  const [errorMessage, setErrorMessage] = useState(initialError);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      setRefreshing(true);
      try {
        const latest = await loadRecentActivityAction();
        if (active) {
          setItems(latest);
          setErrorMessage(null);
        }
      } catch {
        if (active) {
          setErrorMessage("Recent activity could not be refreshed.");
        }
      } finally {
        if (active) setRefreshing(false);
      }
    };

    const intervalId = window.setInterval(() => {
      void refresh();
    }, 30_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <section
      aria-labelledby="recent-activity-heading"
      className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Activity aria-hidden="true" size={20} />
          </span>
          <div>
            <h2 id="recent-activity-heading" className="text-lg font-semibold text-slate-900">
              Recent activity
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Latest recorded actions across school operations.
            </p>
          </div>
        </div>
        <RefreshCw
          size={15}
          aria-label={refreshing ? "Refreshing recent activity" : "Live updates every 30 seconds"}
          className={`mt-1 shrink-0 text-slate-400 ${refreshing ? "animate-spin" : ""}`}
        />
      </div>

      {errorMessage ? (
        <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {errorMessage}
        </p>
      ) : items.length > 0 ? (
        <ol className="mt-5 flex-1 divide-y divide-slate-100">
          {items.slice(0, 5).map((item) => (
            <li key={item.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold text-slate-800">{item.actorName}</p>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {categoryLabels[item.category]}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                <time className="mt-1 block text-xs text-slate-400" dateTime={item.createdAt}>
                  {activityTime(item.createdAt)}
                </time>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
          <Activity size={24} className="text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-700">No activity recorded yet</p>
          <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
            Completed administrative and academic actions will appear here.
          </p>
        </div>
      )}

      <Link
        href="/dashboard/admin/activity-centre"
        className="mt-5 inline-flex items-center gap-1 self-start text-sm font-semibold text-sky-700 hover:text-sky-900"
      >
        Open Activity Centre
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </section>
  );
}
