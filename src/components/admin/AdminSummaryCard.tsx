import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";

type AdminSummaryCardProps = {
  label: string;
  value: number;
  detail: string;
  href: string;
  icon: LucideIcon;
  accent: "blue" | "teal" | "violet" | "amber" | "orange" | "rose";
  pending?: boolean;
};

const accentStyles = {
  blue: "bg-sky-50 text-sky-700 ring-sky-100",
  teal: "bg-teal-50 text-teal-700 ring-teal-100",
  violet: "bg-violet-50 text-violet-700 ring-violet-100",
  amber: "bg-amber-50 text-amber-700 ring-amber-100",
  orange: "bg-orange-50 text-orange-700 ring-orange-100",
  rose: "bg-rose-50 text-rose-700 ring-rose-100",
};

export default function AdminSummaryCard({
  label,
  value,
  detail,
  href,
  icon: Icon,
  accent,
  pending = false,
}: AdminSummaryCardProps) {
  return (
    <Link
      href={href}
      className={[
        "group block rounded-2xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:p-5",
        pending
          ? accent === "orange"
            ? "border-orange-200/80 bg-orange-50/20 hover:border-orange-300 focus-visible:ring-orange-500"
            : "border-rose-200/80 bg-rose-50/20 hover:border-rose-300 focus-visible:ring-rose-500"
          : "border-slate-200 hover:border-sky-200 focus-visible:ring-sky-600",
      ].join(" ")}
    >
      <div className="flex items-start justify-between gap-3">
        <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${accentStyles[accent]}`}>
          <Icon aria-hidden="true" size={21} />
        </span>
        {pending ? (
          <span
            className={[
              "rounded-full px-2.5 py-1 text-[10px] font-semibold",
              accent === "orange"
                ? "bg-orange-100 text-orange-800"
                : "bg-rose-100 text-rose-800",
            ].join(" ")}
          >
            Needs review
          </span>
        ) : (
          <ArrowUpRight
            aria-hidden="true"
            size={17}
            className="text-slate-300 transition group-hover:text-sky-700"
          />
        )}
      </div>
      <p className="mt-4 text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
        {value.toLocaleString()}
      </p>
      <p className="mt-2 text-xs text-slate-500">{detail}</p>
    </Link>
  );
}
