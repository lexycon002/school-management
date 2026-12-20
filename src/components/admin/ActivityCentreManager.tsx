"use client";

import {
  Activity,
  ArrowDown,
  ArrowUp,
  BookOpenCheck,
  CalendarDays,
  ClipboardCheck,
  GraduationCap,
  MessageCircle,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { ActivityCategory, UserRole } from "@prisma/client";
import {
  loadActivityCentreAction,
} from "@/lib/activityCentreActions";
import type {
  ActivityCentreData,
} from "@/lib/activityCentreService";
import type {
  ActivityCentreFilters,
} from "@/lib/activityCentreRules";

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

const workflowModules: {
  title: string;
  categories: ActivityCategory[];
  icon: typeof Users;
  accent: string;
}[] = [
  {
    title: "Admissions",
    categories: [ActivityCategory.ADMISSIONS],
    icon: Users,
    accent: "blue",
  },
  {
    title: "Academic setup",
    categories: [ActivityCategory.ACADEMIC],
    icon: CalendarDays,
    accent: "violet",
  },
  {
    title: "Student records",
    categories: [ActivityCategory.STUDENTS],
    icon: GraduationCap,
    accent: "orange",
  },
  {
    title: "Teaching staff",
    categories: [ActivityCategory.TEACHERS, ActivityCategory.USER_MANAGEMENT],
    icon: BookOpenCheck,
    accent: "teal",
  },
  {
    title: "Assessments",
    categories: [ActivityCategory.RESULTS, ActivityCategory.ASSIGNMENTS],
    icon: ClipboardCheck,
    accent: "rose",
  },
  {
    title: "Parent communication",
    categories: [ActivityCategory.PARENT_COMMUNICATION],
    icon: MessageCircle,
    accent: "emerald",
  },
];

const accentStyles: Record<string, string> = {
  blue: "bg-blue-50 text-blue-700 ring-blue-100",
  violet: "bg-violet-50 text-violet-700 ring-violet-100",
  orange: "bg-orange-50 text-orange-700 ring-orange-100",
  teal: "bg-teal-50 text-teal-700 ring-teal-100",
  rose: "bg-rose-50 text-rose-700 ring-rose-100",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
};

const workflowRowClasses = [
  "lg:row-start-1",
  "lg:row-start-2",
  "lg:row-start-3",
];

function formatTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatClock(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function eventCount(
  counts: Record<ActivityCategory, number>,
  categories: ActivityCategory[]
): number {
  return categories.reduce((total, category) => total + counts[category], 0);
}

export default function ActivityCentreManager({
  initialData,
  initialFilters,
}: {
  initialData: ActivityCentreData;
  initialFilters: ActivityCentreFilters;
}) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState(initialFilters);
  const [searchDraft, setSearchDraft] = useState(initialFilters.search);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const workflowGridRef = useRef<HTMLDivElement>(null);
  const workflowCardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const schoolCoreRef = useRef<HTMLDivElement>(null);
  const [connectorLayout, setConnectorLayout] = useState<{
    viewBox: string;
    trunk: string | null;
    paths: string[];
  }>({ viewBox: "", trunk: null, paths: [] });

  const loadData = useCallback(async (nextFilters: ActivityCentreFilters) => {
    const result = await loadActivityCentreAction(nextFilters);
    if (!result.success) {
      setErrorMessage(result.error);
      return;
    }

    setData(result.data);
    setFilters((current) => ({ ...current, page: result.data.page }));
    setErrorMessage(null);
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void loadData(filters);
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, [filters, loadData]);

  useEffect(() => {
    const grid = workflowGridRef.current;
    const core = schoolCoreRef.current;
    const cards = workflowCardRefs.current.slice(0, workflowModules.length);
    if (!grid || !core || cards.some((card) => !card)) {
      return;
    }

    let animationFrame = 0;
    const measureConnectors = () => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() => {
        const gridRect = grid.getBoundingClientRect();
        const coreRect = core.getBoundingClientRect();
        const cardRects = cards.map((card) => card!.getBoundingClientRect());
        if (gridRect.width === 0 || gridRect.height === 0) {
          return;
        }

        const relative = (value: number, origin: number) => value - origin;
        const coreCenterX =
          relative(coreRect.left + coreRect.width / 2, gridRect.left);
        const coreCenterY =
          relative(coreRect.top + coreRect.height / 2, gridRect.top);
        const radius = Math.min(coreRect.width, coreRect.height) / 2;
        const leftColumn = cardRects.slice(0, 3);
        const rightColumn = cardRects.slice(3);
        const isDesktopLayout =
          leftColumn.every((rect) => rect.right <= coreRect.left) &&
          rightColumn.every((rect) => rect.left >= coreRect.right);

        if (isDesktopLayout) {
          const paths = cardRects.map((rect, index) => {
            const isLeftCard = index < 3;
            const startX = relative(
              isLeftCard ? rect.right : rect.left,
              gridRect.left
            );
            const startY = relative(rect.top + rect.height / 2, gridRect.top);
            const rowOffset = (index % 3 - 1) * radius * 0.58;
            const endX =
              coreCenterX +
              (isLeftCard ? -1 : 1) *
                Math.sqrt(Math.max(0, radius ** 2 - rowOffset ** 2));
            const endY = coreCenterY + rowOffset;
            const deltaX = endX - startX;
            const firstControlX = startX + deltaX * 0.48;
            const secondControlX = endX - deltaX * 0.48;

            return `M ${startX} ${startY} C ${firstControlX} ${startY}, ${secondControlX} ${endY}, ${endX} ${endY}`;
          });

          setConnectorLayout({
            viewBox: `0 0 ${gridRect.width} ${gridRect.height}`,
            trunk: null,
            paths,
          });
          return;
        }

        const cardCentersY = cardRects.map((rect) =>
          relative(rect.top + rect.height / 2, gridRect.top)
        );
        const cardLeft = Math.min(
          ...cardRects.map((rect) => relative(rect.left, gridRect.left))
        );
        const spineX = Math.max(8, cardLeft - 18);
        const coreBottom = relative(coreRect.bottom, gridRect.top);
        const bendY = coreBottom + 18;
        const trunk = `M ${coreCenterX} ${coreBottom} C ${coreCenterX} ${bendY}, ${spineX} ${bendY}, ${spineX} ${Math.max(...cardCentersY)}`;
        const paths = cardRects.map((rect, index) => {
          const startX = relative(rect.left, gridRect.left);
          const startY = cardCentersY[index];
          return `M ${spineX} ${startY} C ${spineX + 6} ${startY}, ${startX - 6} ${startY}, ${startX} ${startY}`;
        });

        setConnectorLayout({
          viewBox: `0 0 ${gridRect.width} ${gridRect.height}`,
          trunk,
          paths,
        });
      });
    };

    const observer = new ResizeObserver(measureConnectors);
    observer.observe(grid);
    observer.observe(core);
    cards.forEach((card) => observer.observe(card!));
    window.addEventListener("resize", measureConnectors);
    measureConnectors();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", measureConnectors);
      observer.disconnect();
    };
  }, [data.categoryCounts]);

  const submitFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextFilters = { ...filters, search: searchDraft, page: 1 };
    setFilters(nextFilters);
    startTransition(() => {
      void loadData(nextFilters);
    });
  };

  const chooseCategory = (category: ActivityCategory) => {
    const nextFilters: ActivityCentreFilters = {
      ...filters,
      category: filters.category === category ? "" : category,
      page: 1,
    };
    setFilters(nextFilters);
    startTransition(() => {
      void loadData(nextFilters);
    });
  };

  const clearFilters = () => {
    const nextFilters: ActivityCentreFilters = {
      page: 1,
      pageSize: filters.pageSize,
      search: "",
      category: "",
      actorId: "",
      actorRole: "",
      startDate: "",
      endDate: "",
    };
    setSearchDraft("");
    setFilters(nextFilters);
    startTransition(() => {
      void loadData(nextFilters);
    });
  };

  const changePage = (page: number) => {
    const nextFilters = { ...filters, page };
    setFilters(nextFilters);
    startTransition(() => {
      void loadData(nextFilters);
    });
  };

  const renderWorkflowCards = (
    modules: typeof workflowModules,
    startIndex: number,
    columnClass: string
  ) =>
    modules.map((module, index) => {
      const moduleIndex = startIndex + index;
      const Icon = module.icon;
      const count = eventCount(data.categoryCounts, module.categories);
      const category = module.categories[0];

      return (
        <button
          key={module.title}
          ref={(element) => {
            workflowCardRefs.current[moduleIndex] = element;
          }}
          type="button"
          onClick={() => chooseCategory(category)}
          aria-pressed={filters.category === category}
          className={`relative z-10 ml-9 flex min-h-14 w-auto items-center gap-2 rounded-2xl border bg-white/95 p-2 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md lg:ml-0 lg:h-14 lg:min-h-14 lg:w-52 ${columnClass} ${workflowRowClasses[index]} ${
            filters.category === category
              ? "border-blue-300 ring-2 ring-blue-100"
              : "border-slate-200"
          }`}
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${accentStyles[module.accent]}`}
          >
            <Icon size={16} aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold text-slate-900">
              {module.title}
            </span>
            <span className="block text-[11px] text-slate-500">
              {count.toLocaleString()} recorded{" "}
              {count === 1 ? "activity" : "activities"}
            </span>
          </span>
        </button>
      );
    });

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-sky-700">Administration</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            School Activity Centre
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            A live, auditable view of actions recorded across school operations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadData(filters)}
          disabled={isPending}
          className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw size={15} className={isPending ? "animate-spin" : ""} />
          Refresh
        </button>
      </header>

      <section
        aria-label="Live school activity workflow"
        className="relative overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-sm"
      >
        <div className="absolute inset-0 bg-[radial-gradient(#dbe4f0_0.8px,transparent_0.8px)] [background-size:18px_18px] opacity-60" />
        <div className="relative flex items-center justify-between border-b border-slate-100 bg-white/80 px-5 py-4 sm:px-7">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span className="text-slate-400">School operations</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-800">Live activity workflow</span>
          </div>
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
            Live
          </span>
        </div>

        <div className="relative px-5 py-7 sm:px-8 sm:py-9">
          <div
            ref={workflowGridRef}
            className="relative isolate grid grid-cols-1 items-center gap-y-3 lg:min-h-[26rem] lg:grid-cols-[minmax(0,1fr)_13rem_minmax(0,1fr)] lg:grid-rows-[repeat(3,minmax(7rem,1fr))] lg:gap-x-8"
          >
            {connectorLayout.viewBox && (
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
                viewBox={connectorLayout.viewBox}
                preserveAspectRatio="none"
              >
                {connectorLayout.trunk && (
                  <path
                    d={connectorLayout.trunk}
                    fill="none"
                    stroke="#93c5fd"
                    strokeDasharray="4 8"
                    strokeWidth="2"
                  />
                )}
                {connectorLayout.paths.map((path, index) => (
                  <path
                    key={index}
                    d={path}
                    fill="none"
                    stroke="#60a5fa"
                    strokeDasharray="4 8"
                    strokeWidth="2"
                  />
                ))}
              </svg>
            )}

            {renderWorkflowCards(
              workflowModules.slice(0, 3),
              0,
              "lg:col-start-1 lg:justify-self-start"
            )}

            <div className="relative z-10 order-first row-start-1 flex justify-center lg:order-none lg:col-start-2 lg:row-start-1 lg:row-span-3">
              <div
                ref={schoolCoreRef}
                className="relative flex h-32 w-32 items-center justify-center rounded-full border border-blue-100 bg-blue-50/60 shadow-[0_0_0_8px_rgba(219,234,254,0.35)] sm:h-36 sm:w-36 lg:h-44 lg:w-44 lg:shadow-[0_0_0_12px_rgba(219,234,254,0.35)]"
              >
                <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full border border-slate-200 bg-white text-center shadow-lg sm:h-28 sm:w-28 lg:h-36 lg:w-36">
                  <Activity size={26} className="text-blue-600" aria-hidden="true" />
                  <p className="mt-2 text-sm font-bold text-slate-900">School Core</p>
                  <p className="mt-1 text-[11px] text-slate-500">Activity stream</p>
                </div>
              </div>
            </div>

            {renderWorkflowCards(
              workflowModules.slice(3),
              3,
              "lg:col-start-3 lg:justify-self-end"
            )}
          </div>
        </div>

        <div className="relative border-t border-slate-100 bg-white/90 px-5 py-4 sm:px-7">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">
              Latest activity
            </h2>
            <time className="font-mono text-xs font-semibold text-slate-400">
              {formatClock(data.refreshedAt)}
            </time>
          </div>
          {data.items.length > 0 ? (
            <ol className="space-y-2">
              {data.items.slice(0, 3).map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
                >
                  <time className="font-mono text-xs text-slate-400">
                    {formatClock(item.createdAt)}
                  </time>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                    {categoryLabels[item.category]}
                  </span>
                  <span className="font-medium text-slate-700">{item.actorName}</span>
                  <span className="text-slate-500">{item.description}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-500">
              Activity will appear here after an authorized school action is recorded.
            </p>
          )}
        </div>
      </section>

      <section
        aria-label="Activity summary"
        className="grid gap-3 sm:grid-cols-3"
      >
        <SummaryCard label="Recorded activities" value={data.summary.total} />
        <SummaryCard label="Today" value={data.summary.today} />
        <SummaryCard label="This week" value={data.summary.thisWeek} />
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Activity history</h2>
            <p className="mt-1 text-sm text-slate-500">
              Search and filter recorded events. Updates are checked automatically every 30 seconds.
            </p>
          </div>
          <form
            onSubmit={submitFilters}
            className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6"
          >
            <label className="relative sm:col-span-2 xl:col-span-2">
              <span className="sr-only">Search activities</span>
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="Search user, activity, record..."
                maxLength={100}
                className="min-h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </label>
            <label>
              <span className="sr-only">Activity category</span>
              <select
                value={filters.category ?? ""}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    category:
                      Object.values(ActivityCategory).find(
                        (category) => category === event.target.value
                      ) ?? "",
                    page: 1,
                  })
                }
                className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
              >
                <option value="">All categories</option>
                {Object.values(ActivityCategory).map((category) => (
                  <option value={category} key={category}>
                    {categoryLabels[category]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Actor</span>
              <select
                value={filters.actorId ?? ""}
                onChange={(event) =>
                  setFilters({ ...filters, actorId: event.target.value, page: 1 })
                }
                className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
              >
                <option value="">All users</option>
                {data.actors.map((actor) => (
                  <option value={actor.id} key={actor.id}>
                    {actor.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">User role</span>
              <select
                value={filters.actorRole ?? ""}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    actorRole:
                      Object.values(UserRole).find(
                        (role) => role === event.target.value
                      ) ?? "",
                    page: 1,
                  })
                }
                className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
              >
                <option value="">All roles</option>
                {Object.values(UserRole).map((role) => (
                  <option key={role} value={role}>
                    {role[0] + role.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Start date</span>
              <input
                type="date"
                value={filters.startDate ?? ""}
                onChange={(event) =>
                  setFilters({ ...filters, startDate: event.target.value, page: 1 })
                }
                className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700"
              />
            </label>
            <label>
              <span className="sr-only">End date</span>
              <input
                type="date"
                value={filters.endDate ?? ""}
                onChange={(event) =>
                  setFilters({ ...filters, endDate: event.target.value, page: 1 })
                }
                className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700"
              />
            </label>
            <div className="flex gap-2 sm:col-span-2 xl:col-span-6">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
              >
                <Search size={15} aria-hidden="true" />
                Apply filters
              </button>
              <button
                type="button"
                onClick={clearFilters}
                disabled={isPending}
                className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Clear
              </button>
            </div>
          </form>
        </div>

        {errorMessage && (
          <p role="alert" className="m-5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {errorMessage}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-[950px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">Date and time</th>
                <th scope="col" className="px-5 py-3 font-semibold">User</th>
                <th scope="col" className="px-5 py-3 font-semibold">Activity</th>
                <th scope="col" className="px-5 py-3 font-semibold">Outcome</th>
                <th scope="col" className="px-5 py-3 font-semibold">Category</th>
                <th scope="col" className="px-5 py-3 font-semibold">Description</th>
                <th scope="col" className="px-5 py-3 font-semibold">Affected record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((item) => (
                <tr key={item.id} className="align-top hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                    {formatTime(item.createdAt)}
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-semibold text-slate-800">{item.actorName}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{item.actorRole}</p>
                  </td>
                  <td className="px-5 py-4 font-medium text-slate-700">{item.action}</td>
                  <td className="px-5 py-4">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      {item.outcome === "SUCCESS" ? "Successful" : "Failed"}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                      {categoryLabels[item.category]}
                    </span>
                  </td>
                  <td className="max-w-sm px-5 py-4 text-slate-600">{item.description}</td>
                  <td className="px-5 py-4 text-slate-500">
                    {item.entityType
                      ? `${item.entityType}${item.entityId ? ` · ${item.entityId}` : ""}`
                      : "—"}
                  </td>
                </tr>
              ))}
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-14 text-center">
                    <Activity size={25} className="mx-auto text-slate-300" aria-hidden="true" />
                    <p className="mt-3 font-semibold text-slate-700">No activity found</p>
                    <p className="mt-1 text-sm text-slate-500">
                      Try adjusting the filters or check again after a school action is recorded.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            Showing {data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1}
            {"–"}
            {Math.min(data.page * data.pageSize, data.total)} of {data.total}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => changePage(data.page - 1)}
              disabled={isPending || data.page <= 1}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              <ArrowUp size={14} className="-rotate-90" aria-hidden="true" />
              Previous
            </button>
            <span className="px-2 text-xs text-slate-500">
              Page {data.page} of {data.totalPages}
            </span>
            <button
              type="button"
              onClick={() => changePage(data.page + 1)}
              disabled={isPending || data.page >= data.totalPages}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              Next
              <ArrowDown size={14} className="-rotate-90" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
        {value.toLocaleString()}
      </p>
    </div>
  );
}
