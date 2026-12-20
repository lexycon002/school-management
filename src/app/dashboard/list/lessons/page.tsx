
import FormContainer from "@/components/FormContainer";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import prisma from "@/lib/prisma";
import { ITEM_PER_PAGE } from "@/lib/settings";
import { Class, Lesson, Prisma, Subject, Teacher } from "@prisma/client";
import Image from "next/image";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";

type LessonList = Lesson & {
  subject: Subject;
  class: Class;
  teacher: Teacher & {
    user: {
      name: string;
    };
  };
};

const LessonListPage = async ({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) => {
  const session = (await getServerSession(authOptions)) as any;
  const role = session?.user?.role;

  const params = (await searchParams) || {};
  const { page, ...queryParams } = params;

  const p = page ? parseInt(Array.isArray(page) ? page[0] : page) : 1;

  const query: Prisma.LessonWhereInput = {};

  for (const [key, value] of Object.entries(queryParams)) {
    if (!value) continue;

    const val = Array.isArray(value) ? value[0] : value;

    switch (key) {
      case "classId":
        query.classId = parseInt(val);
        break;

      case "teacherId":
        query.teacherId = val;
        break;

      case "search":
        query.OR = [
          {
            subject: {
              name: {
                contains: val,
                mode: "insensitive",
              },
            },
          },
          {
            teacher: {
              is: {
                user: {
                  is: {
                    name: {
                      contains: val,
                      mode: "insensitive",
                    },
                  },
                },
              },
            },
          },
        ];
        break;
    }
  }

  if (role === "teacher" && session?.user?.id) {
    query.teacher = { userId: session.user.id };
  }

  const [data, count] = await prisma.$transaction([
    prisma.lesson.findMany({
      where: query,
      include: {
        subject: {
          select: { name: true },
        },
        class: {
          select: { name: true },
        },
        teacher: {
          include: {
            user: {
              select: { name: true },
            },
          },
        },
      },
      take: ITEM_PER_PAGE,
      skip: ITEM_PER_PAGE * (p - 1),
    }),

    prisma.lesson.count({
      where: query,
    }),
  ]);

  const columns = [
    { header: "Subject Name", accessor: "name" },
    { header: "Class", accessor: "class" },
    {
      header: "Teacher",
      accessor: "teacher",
      className: "hidden md:table-cell",
    },
    ...(role === "admin"
      ? [{ header: "Actions", accessor: "action" }]
      : []),
  ];

  const renderRow = (item: LessonList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 even:bg-slate-50 text-sm hover:bg-secondary"
    >
      <td className="flex items-center gap-4 p-4">
        {item.subject.name}
      </td>

      <td>{item.class.name}</td>

      <td className="hidden md:table-cell">
        {item.teacher.user.name} {item.teacher.surname ?? ""}
      </td>

      <td>
        <div className="flex items-center gap-2">
          {role === "admin" && (
            <>
              <FormContainer table="lesson" type="update" data={item} />
              <FormContainer table="lesson" type="delete" id={item.id} />
            </>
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
          All Lessons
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
              <FormContainer table="lesson" type="create" />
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

export default LessonListPage;
