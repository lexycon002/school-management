import AttendanceChart from "./AttendanceChart";
import prisma from "@/lib/prisma";
import { ApplicationStatus } from "@prisma/client";
import { ClipboardCheck } from "lucide-react";

const AttendanceChartContainer = async () => {
  const now = new Date();
  const startOfWeek = new Date(now);
  const dayOfWeek = startOfWeek.getDay();
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  startOfWeek.setDate(startOfWeek.getDate() - daysSinceMonday);
  startOfWeek.setHours(0, 0, 0, 0);

  const resData = await prisma.attendance.findMany({
    where: {
      date: {
        gte: startOfWeek,
        lte: now,
      },
      student: {
        user: {
          isActive: true,
          applicationStatus: ApplicationStatus.APPROVED,
        },
      },
    },
    select: {
      date: true,
      present: true,
    },
  });

  const daysOfWeek = ["Mon", "Tue", "Wed", "Thu", "Fri"];

  const attendanceMap: { [key: string]: { present: number; absent: number } } =
    {
      Mon: { present: 0, absent: 0 },
      Tue: { present: 0, absent: 0 },
      Wed: { present: 0, absent: 0 },
      Thu: { present: 0, absent: 0 },
      Fri: { present: 0, absent: 0 },
    };

  resData.forEach((item) => {
    const itemDate = new Date(item.date);
    const dayOfWeek = itemDate.getDay();
    
    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      const dayName = daysOfWeek[dayOfWeek - 1];

      if (item.present) {
        attendanceMap[dayName].present += 1;
      } else {
        attendanceMap[dayName].absent += 1;
      }
    }
  });

  const data = daysOfWeek.map((day) => ({
    name: day,
    present: attendanceMap[day].present,
    absent: attendanceMap[day].absent,
  }));
  const displayedRecordCount = data.reduce(
    (count, day) => count + day.present + day.absent,
    0
  );

  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Attendance overview</h2>
          <p className="mt-1 text-sm text-slate-500">
            Weekday attendance records this week, Monday through today.
          </p>
        </div>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
          {displayedRecordCount.toLocaleString()} records
        </span>
      </div>
      {displayedRecordCount > 0 ? (
        <AttendanceChart data={data} />
      ) : (
        <div className="flex h-72 flex-col items-center justify-center gap-3 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <ClipboardCheck aria-hidden="true" size={20} />
          </span>
          <p className="max-w-64 text-sm text-slate-500">
            No attendance records for this week yet.
          </p>
        </div>
      )}
    </section>
  );
};

export default AttendanceChartContainer;