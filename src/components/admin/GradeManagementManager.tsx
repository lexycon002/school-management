"use client";

import type { Grade } from "@prisma/client";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { toast } from "react-toastify";
import ConfirmationDialog from "@/components/ConfirmationDialog";
import {
  createGrade,
  setGradeActive,
} from "@/lib/actions";
import {
  getSchoolGradeLabel,
  schoolGradeLevels,
} from "@/lib/studentRegistrationGrades";

type GradeRecord = Grade & {
  _count: { classes: number; students: number };
  classes: Array<{
    id: number;
    name: string;
    isActive: boolean;
    _count: { students: number };
  }>;
};

type GradeStatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

function GradeCard({ grade }: { grade: GradeRecord }) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<boolean | null>(null);
  const label = getSchoolGradeLabel(grade.level) ?? `Unsupported level ${grade.level}`;
  const storedLabelMatches =
    grade.displayName.replace(/\s+/g, "").toLocaleUpperCase() === label;

  const updateStatus = async () => {
    if (pendingStatus === null) return false;
    setIsSaving(true);
    try {
      const result = await setGradeActive({
        id: grade.id,
        isActive: pendingStatus,
      });
      if (!result.success) {
        toast.error(result.error ?? "Unable to update grade status.");
        return false;
      }
      toast.success(`${label} ${pendingStatus ? "activated" : "deactivated"}.`);
      router.refresh();
      return true;
    } catch {
      toast.error("Unable to update grade status. Please try again.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{label}</h2>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Level {grade.level}
          </p>
          <span
            className={[
              "mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold",
              grade.isActive
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-600",
            ].join(" ")}
          >
            {grade.isActive ? "Active" : "Inactive"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setPendingStatus(!grade.isActive)}
          disabled={isSaving}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? "Saving..." : grade.isActive ? "Deactivate" : "Activate"}
        </button>
      </header>
      <ConfirmationDialog
        open={pendingStatus !== null}
        title={`${pendingStatus ? "Activate" : "Deactivate"} ${label}?`}
        description={
          <p>
            This will {pendingStatus ? "make" : "stop"} {label} available for
            school operations.
          </p>
        }
        confirmLabel={pendingStatus ? "Activate grade" : "Deactivate grade"}
        onCancel={() => setPendingStatus(null)}
        onConfirm={updateStatus}
      />

      {!storedLabelMatches && (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          The stored database label is &quot;{grade.displayName}&quot;, but this level is
          displayed as {label}. An authorized data correction is needed to
          reconcile the stored label.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
        <p>
          <span className="font-semibold text-slate-900">
            {grade._count.classes}
          </span>{" "}
          <span className="text-slate-600">class arms</span>
        </p>
        <p>
          <span className="font-semibold text-slate-900">
            {grade._count.students}
          </span>{" "}
          <span className="text-slate-600">students</span>
        </p>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Classes & student counts
        </h3>
        {grade.classes.length > 0 ? (
          <ul className="mt-2 divide-y divide-slate-100">
            {grade.classes.map((schoolClass) => (
              <li
                key={schoolClass.id}
                className="flex items-center justify-between gap-3 py-2 text-sm"
              >
                <span className="font-medium text-slate-800">
                  {schoolClass.name}
                  {!schoolClass.isActive && (
                    <span className="ml-2 text-xs text-slate-500">
                      Inactive
                    </span>
                  )}
                </span>
                <span className="text-slate-600">
                  {schoolClass._count.students} students
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-500">
            No class arms have been created for this grade.
          </p>
        )}
      </div>
    </article>
  );
}

function CreateGradeForm({ grades }: { grades: GradeRecord[] }) {
  const router = useRouter();
  const existingLevels = new Set(grades.map((grade) => grade.level));
  const availableLevels = schoolGradeLevels.filter(
    (grade) => !existingLevels.has(grade.level)
  );
  const [level, setLevel] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    startTransition(async () => {
      try {
        const result = await createGrade({
          level: Number(level),
        });
        if (!result.success) {
          setMessage(result.error ?? "Unable to create the grade.");
          return;
        }
        toast.success("Grade created.");
        setLevel("");
        router.refresh();
      } catch {
        setMessage("Unable to create the grade. Please try again.");
      }
    });
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Create a grade</h2>
      <p className="mt-1 text-sm text-slate-600">
        Add one of the six school levels. Each level can only be created once.
      </p>
      {availableLevels.length > 0 ? (
        <form
          onSubmit={create}
          className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          <div className="flex flex-col gap-2">
            <label
              htmlFor="new-grade-level"
              className="text-sm font-medium text-slate-700"
            >
              School grade
            </label>
            <select
              id="new-grade-level"
              required
              value={level}
              onChange={(event) => setLevel(event.target.value)}
              disabled={isPending}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-100"
            >
              <option value="">Select a grade level</option>
              {availableLevels.map((grade) => (
                <option key={grade.level} value={grade.level}>
                  {grade.label}
                </option>
              ))}
            </select>
          </div>
          {message && (
            <p role="alert" className="text-sm text-red-600 md:col-span-2">
              {message}
            </p>
          )}
          <button
            type="submit"
            disabled={isPending || !level}
            className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50 md:col-span-2"
          >
            {isPending ? "Creating grade..." : "Create grade"}
          </button>
        </form>
      ) : (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          All six grade levels are configured.
        </p>
      )}
    </section>
  );
}

export default function GradeManagementManager({
  grades,
}: {
  grades: GradeRecord[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<GradeStatusFilter>("ALL");
  const activeCount = grades.filter((grade) => grade.isActive).length;
  const filteredGrades = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return grades.filter((grade) => {
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && grade.isActive) ||
        (statusFilter === "INACTIVE" && !grade.isActive);
      const standardName = getSchoolGradeLabel(grade.level)?.toLocaleLowerCase();
      const matchesSearch =
        normalizedSearch.length === 0 ||
        grade.displayName.toLocaleLowerCase().includes(normalizedSearch) ||
        (standardName?.includes(normalizedSearch) ?? false) ||
        grade.classes.some((schoolClass) =>
          schoolClass.name.toLocaleLowerCase().includes(normalizedSearch)
        );
      return matchesStatus && matchesSearch;
    });
  }, [grades, search, statusFilter]);

  return (
    <main className="m-4 flex-1 space-y-5 rounded-xl bg-slate-50 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-sky-700">Academic structure</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Grades management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure the six school grades before creating their class arms.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
          <span className="font-semibold text-slate-900">{grades.length}</span>
          <span className="text-slate-600"> total · </span>
          <span className="font-semibold text-slate-900">{activeCount}</span>
          <span className="text-slate-600"> active</span>
        </div>
      </header>

      <CreateGradeForm grades={grades} />

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Existing grades
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Search by grade or class arm and filter by activation status.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            Search grades and classes
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by grade or class name"
              className="rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            Status
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as GradeStatusFilter)
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
            >
              <option value="ALL">All grades</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </label>
        </div>

        {filteredGrades.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredGrades.map((grade) => (
              <GradeCard key={grade.id} grade={grade} />
            ))}
          </div>
        ) : (
          <div
            role="status"
            className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600"
          >
            {grades.length === 0
              ? "No grades are configured yet. Create the required school levels above."
              : "No grades match the current search and filter."}
          </div>
        )}
      </section>
    </main>
  );
}
