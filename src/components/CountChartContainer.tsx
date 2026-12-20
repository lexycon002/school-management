import CountChart from "./CountChart";
import prisma from "@/lib/prisma";
import { ApplicationStatus } from "@prisma/client";
import { Users } from "lucide-react";

const CountChartContainer = async () => {
  const data = await prisma.student.groupBy({
    by: ["sex"],
    where: {
      user: {
        isActive: true,
        applicationStatus: ApplicationStatus.APPROVED,
      },
    },
    _count: true,
  });

  const boys = data.find((d) => d.sex === "MALE")?._count || 0;
  const girls = data.find((d) => d.sex === "FEMALE")?._count || 0;
  const total = boys + girls;
  const boysPercent = total ? Math.round((boys / total) * 100) : 0;
  const girlsPercent = total ? Math.round((girls / total) * 100) : 0;

  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Students by gender</h2>
          <p className="mt-1 text-sm text-slate-500">Active, approved student records</p>
        </div>
        <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
          {total.toLocaleString()} students
        </span>
      </div>
      {total > 0 ? (
        <CountChart boys={boys} girls={girls} />
      ) : (
        <div className="flex h-64 flex-col items-center justify-center gap-3 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Users aria-hidden="true" size={20} />
          </span>
          <p className="max-w-56 text-sm text-slate-500">
            No approved student records yet.
          </p>
        </div>
      )}
      {total > 0 ? (
        <div className="flex flex-wrap justify-center gap-x-10 gap-y-3 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-sky-600" />
            <p className="text-sm font-medium text-slate-700">
              Boys <span className="text-slate-500">{boys.toLocaleString()} ({boysPercent}%)</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-teal-500" />
            <p className="text-sm font-medium text-slate-700">
              Girls <span className="text-slate-500">{girls.toLocaleString()} ({girlsPercent}%)</span>
            </p>
          </div>
        </div>
      ) : (
        <p className="border-t border-slate-100 pt-4 text-center text-xs text-slate-400">
          Distribution appears when approved records are available.
        </p>
      )}
    </section>
  );
};

export default CountChartContainer;