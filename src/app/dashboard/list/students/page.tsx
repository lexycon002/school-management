
import FormContainer from "@/components/FormContainer";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import prisma from "@/lib/prisma";
import { ITEM_PER_PAGE } from "@/lib/settings";
import { teacherAssignedClassScope } from "@/lib/authorization";
import { Class, Prisma, Student } from "@prisma/client";
import Image from "next/image";
import Link from "next/link";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";

type StudentList = Student & {
  class: Class | null;
  user: {
    name: string;
    username: string;
  };
};

const StudentListPage = async ({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) => {
  const params = (await searchParams) || {};
  const session = (await getServerSession(authOptions)) as any;
  const role = session?.user?.role;

  const { page, ...queryParams } = params;
  const p = page ? parseInt(Array.isArray(page) ? page[0] : page) : 1;

  // URL PARAMS CONDITION
  const query: Prisma.StudentWhereInput = {};

  for (const [key, value] of Object.entries(queryParams)) {
    if (!value) continue;

    const val = Array.isArray(value) ? value[0] : value;

    switch (key) {
      case "teacherId":
        query.class = {
          lessons: {
            some: {
              teacher: {
                userId: val,
              },
            },
          },
        };
        break;

      case "search":
        query.OR = [
          {
            user: {
              is: {
                name: {
                  contains: val,
                  mode: "insensitive",
                },
              },
            },
          },
          {
            surname: {
              contains: val,
              mode: "insensitive",
            },
          },
        ];
        break;
    }
  }

  const scopedQuery: Prisma.StudentWhereInput =
    role === "teacher" && session?.user?.id
      ? {
          AND: [query, { class: teacherAssignedClassScope(session.user.id) }],
          user: { isActive: true, applicationStatus: "APPROVED" },
        }
      : query;

  const [data, count] = await prisma.$transaction([
    prisma.student.findMany({
      where: scopedQuery,
      include: {
        user: {
          select: {
            name: true,
            username: true,
          },
        },
        class: true,
      },
      take: ITEM_PER_PAGE,
      skip: ITEM_PER_PAGE * (p - 1),
    }),

    prisma.student.count({
      where: scopedQuery,
    }),
  ]);

  // Table columns
  const columns = [
    { header: "Info", accessor: "info" },
    {
      header: "Student ID",
      accessor: "studentId",
      className: "hidden md:table-cell",
    },
    {
      header: "Grade",
      accessor: "grade",
      className: "hidden md:table-cell",
    },
    {
      header: "Phone",
      accessor: "phone",
      className: "hidden lg:table-cell",
    },
    {
      header: "Address",
      accessor: "address",
      className: "hidden lg:table-cell",
    },
    ...(role === "admin"
      ? [{ header: "Actions", accessor: "action" }]
      : []),
  ];

  // Row renderer
  const renderRow = (item: StudentList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 even:bg-slate-50 text-sm hover:bg-gray-100"
    >
      <td className="flex items-center gap-4 p-4">
        <Image
          src={item.img || "/avatar.png"}
          alt=""
          width={40}
          height={40}
          className="md:hidden xl:block w-10 h-10 rounded-full object-cover"
        />

        <div className="flex flex-col">
          <h3 className="font-semibold">
            {item.user.name} {item.otherName ?? ""} {item.surname}
          </h3>
          <p className="text-xs text-gray-500">
            {item.class?.name ?? "Not assigned"}
          </p>
        </div>
      </td>

      <td className="hidden md:table-cell">{item.user.username}</td>

      <td className="hidden md:table-cell">
        {item.class?.name?.[0] ?? "—"}
      </td>

      <td className="hidden md:table-cell">{item.phone}</td>

      <td className="hidden md:table-cell">{item.address}</td>

      <td>
        <div className="flex items-center gap-2">
          <Link href={`/dashboard/list/students/${item.id}`}>
            <button className="w-7 h-7 flex items-center justify-center rounded-full bg-myBrown">
              <Image src="/view.png" alt="" width={16} height={16} />
            </button>
          </Link>

          {role === "admin" && (
            <FormContainer table="student" type="delete" id={item.id} />
          )}
        </div>
      </td>
    </tr>
  );

  return (
    <div className="bg-white p-4 rounded-md flex-1 m-4 mt-0">
      {/* TOP */}
      <div className="flex items-center justify-between">
        <h1 className="hidden md:block text-lg font-semibold">
          All Students
        </h1>

        <div className="flex flex-col md:flex-row items-center gap-4 w-full md:w-auto">
          <TableSearch />

          <div className="flex items-center gap-4 self-end">
            <button className="w-8 h-8 flex items-center justify-center rounded-full bg-myBrown">
              <Image src="/filter.png" alt="" width={14} height={14} />
            </button>

            <button className="w-8 h-8 flex items-center justify-center rounded-full bg-myBrown">
              <Image src="/sort.png" alt="" width={14} height={14} />
            </button>

            {role === "admin" && (
              <FormContainer table="student" type="create" />
            )}
          </div>
        </div>
      </div>

      {/* LIST */}
      <Table columns={columns} renderRow={renderRow} data={data} />

      {/* PAGINATION */}
      <Pagination page={p} count={count} />
    </div>
  );
};

export default StudentListPage;
