import { Class, Grade, Prisma, Teacher } from "@prisma/client";
import { getServerSession } from "next-auth/next";
import Link from "next/link";
import { authOptions } from "@/lib/authOptions";
import { teacherAssignedClassScope } from "@/lib/authorization";
import prisma from "@/lib/prisma";
import { ITEM_PER_PAGE } from "@/lib/settings";
import {
  getSchoolGradeLabel,
  studentRegistrationGradeLevels,
} from "@/lib/studentRegistrationGrades";
import FormContainer from "@/components/FormContainer";
import ClassForm from "@/components/forms/ClassForm";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import ClassStatusAction from "@/components/admin/ClassStatusAction";
import { getClassCreationOptions } from "@/lib/academicStructureQueries";

type ClassList = Class & {
  grade: Pick<Grade, "displayName" | "level">;
  supervisor:
    | (Pick<Teacher, "id" | "surname"> & {
        user: { name: string };
      })
    | null;
  _count: { students: number };
};

interface PageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

const ClassListPage = async ({ searchParams }: PageProps) => {
  const resolvedParams = (await searchParams) || {};
  const filteredParams = Object.fromEntries(
    Object.entries(resolvedParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ])
  ) as { [key: string]: string | undefined };

  const session = (await getServerSession(authOptions)) as
    | { user?: { role?: string; id?: string } }
    | null;
  const role = session?.user?.role;
  const columns = [
    { header: "Class name", accessor: "name" },
    { header: "Capacity", accessor: "capacity", className: "hidden sm:table-cell" },
    { header: "Students", accessor: "students", className: "hidden sm:table-cell" },
    { header: "Grade", accessor: "grade", className: "hidden md:table-cell" },
    { header: "Supervisor", accessor: "supervisor", className: "hidden lg:table-cell" },
    { header: "Status", accessor: "status" },
    ...(role === "admin" ? [{ header: "Actions", accessor: "action" }] : []),
  ];

  const renderRow = (item: ClassList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 text-sm even:bg-slate-50 hover:bg-secondary"
    >
      <td className="p-4 font-medium">{item.name}</td>
      <td className="hidden sm:table-cell">{item.capacity}</td>
      <td className="hidden sm:table-cell">{item._count.students}</td>
      <td className="hidden md:table-cell">
        {getSchoolGradeLabel(item.grade.level) ?? `Unsupported level ${item.grade.level}`}
      </td>
      <td className="hidden lg:table-cell">
        {item.supervisor
          ? `${item.supervisor.user.name} ${item.supervisor.surname}`
          : "Not assigned"}
      </td>
      <td>
        <span
          className={[
            "rounded-full px-2.5 py-1 text-xs font-medium",
            item.isActive
              ? "bg-emerald-50 text-emerald-700"
              : "bg-slate-100 text-slate-600",
          ].join(" ")}
        >
          {item.isActive ? "Active" : "Inactive"}
        </span>
      </td>
      {role === "admin" && (
        <td>
          <div className="flex items-center gap-2">
            <FormContainer table="class" type="update" data={item} />
            <ClassStatusAction
              id={item.id}
              name={item.name}
              isActive={item.isActive}
            />
          </div>
        </td>
      )}
    </tr>
  );

  const { page, ...queryParams } = filteredParams;
  const parsedPage = Number.parseInt(page ?? "1", 10);
  const currentPage = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const query: Prisma.ClassWhereInput = {};

  for (const [key, value] of Object.entries(queryParams)) {
    if (value === undefined || value.trim() === "") {
      continue;
    }

    switch (key) {
      case "supervisorId":
        query.supervisorId = value;
        break;
      case "search":
        query.name = { contains: value.trim(), mode: "insensitive" };
        break;
      case "gradeId": {
        const gradeId = Number(value);
        if (Number.isInteger(gradeId) && gradeId > 0) {
          query.gradeId = gradeId;
        }
        break;
      }
      case "status":
        if (value === "active") {
          query.isActive = true;
        } else if (value === "inactive") {
          query.isActive = false;
        }
        break;
      default:
        break;
    }
  }

  const scopedQuery: Prisma.ClassWhereInput =
    role === "teacher" && session?.user?.id
      ? { AND: [query, teacherAssignedClassScope(session.user.id)] }
      : query;
  const creationOptionsPromise =
    role === "admin"
      ? getClassCreationOptions()
      : Promise.resolve(null);

  const [[data, count], filterGrades, creationOptions] = await Promise.all([
    prisma.$transaction([
      prisma.class.findMany({
        where: scopedQuery,
        include: {
          grade: { select: { displayName: true, level: true } },
          supervisor: {
            select: {
              id: true,
              surname: true,
              user: { select: { name: true } },
            },
          },
          _count: { select: { students: true } },
        },
        orderBy: [{ gradeId: "asc" }, { name: "asc" }],
        take: ITEM_PER_PAGE,
        skip: ITEM_PER_PAGE * (currentPage - 1),
      }),
      prisma.class.count({ where: scopedQuery }),
    ]),
    prisma.grade.findMany({
      where: { level: { in: studentRegistrationGradeLevels } },
      select: { id: true, displayName: true, level: true },
      orderBy: { level: "asc" },
    }),
    creationOptionsPromise,
  ]);
  const relatedData = creationOptions ?? { grades: [], teachers: [] };

  return (
    <main className="m-4 flex-1 space-y-5 rounded-xl bg-slate-50 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-sky-700">Academic structure</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Classes &amp; Sections
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Organize class arms under their corresponding grade levels.
          </p>
        </div>
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          {count} {count === 1 ? "class" : "classes"}
        </p>
      </header>

      {role === "admin" && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <ClassForm type="create" relatedData={relatedData} />
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <form
          method="get"
          className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto_auto]"
        >
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            Search class name
            <input
              type="search"
              name="search"
              defaultValue={filteredParams.search ?? ""}
              placeholder="e.g. JSS1A"
              className="rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            Grade
            <select
              name="gradeId"
              defaultValue={filteredParams.gradeId ?? ""}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
            >
              <option value="">All grades</option>
              {filterGrades.map((grade) => (
                <option key={grade.id} value={grade.id}>
                  {getSchoolGradeLabel(grade.level) ?? `Unsupported level ${grade.level}`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
            Status
            <select
              name="status"
              defaultValue={filteredParams.status ?? ""}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <button
            type="submit"
            className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"
          >
            Apply filters
          </button>
          <Link
            href="/dashboard/list/classes"
            className="rounded-lg border border-slate-300 px-4 py-2 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Clear
          </Link>
        </form>

        <div className="mt-5">
          {data.length > 0 ? (
            <Table columns={columns} renderRow={renderRow} data={data} />
          ) : (
            <div
              role="status"
              className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600"
            >
              {Object.values(queryParams).some((value) => value?.trim())
                ? "No classes match the selected search and filters."
                : "No class arms have been configured yet."}
            </div>
          )}
        </div>
        <Pagination page={currentPage} count={count} />
      </section>
    </main>
  );
};

export default ClassListPage;
