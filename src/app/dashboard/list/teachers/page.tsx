
import FormContainer from "@/components/FormContainer";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import prisma from "@/lib/prisma";
import { Class, Prisma, Subject } from "@prisma/client";
import Image from "next/image";
import Link from "next/link";
import { ITEM_PER_PAGE } from "@/lib/settings";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";

type TeacherList = Prisma.TeacherGetPayload<{
  include: {
    subjects: true;
    classes: true;
    user: {
      select: {
        name: true;
        email: true;
        username: true;
      };
    };
  };
}>;

const TeacherListPage = async ({
  searchParams,
}: {
  searchParams: Promise<{
    [key: string]: string | string[] | undefined;
  }>;
}) => {
  const session = await getServerSession(authOptions);
  const role = session?.user?.role;

  const { page, ...queryParams } = await searchParams;

  const p = page
    ? parseInt(Array.isArray(page) ? page[0] : page)
    : 1;

  // URL PARAMS CONDITION
  const query: Prisma.TeacherWhereInput = {};

  for (const [key, value] of Object.entries(queryParams)) {
    if (!value) continue;

    const val = Array.isArray(value) ? value[0] : value;

    switch (key) {
      case "classId":
        query.lessons = {
          some: {
            classId: parseInt(val),
          },
        };
        break;

      case "search":
        query.user = {
          is: {
            name: {
              contains: val,
              mode: "insensitive",
            },
          },
        };
        break;
    }
  }

  if (role === "teacher" && session?.user?.id) {
    query.userId = session.user.id;
  }

  const [data, count] = await prisma.$transaction([
    prisma.teacher.findMany({
      where: query,
      include: {
        subjects: true,
        classes: true,
        user: {
          select: {
            name: true,
            email: true,
            username: true,
          },
        },
      },
      take: ITEM_PER_PAGE,
      skip: ITEM_PER_PAGE * (p - 1),
    }),

    prisma.teacher.count({
      where: query,
    }),
  ]);

  // Table columns
  const columns = [
    { header: "Info", accessor: "info" },
    {
      header: "Teacher ID",
      accessor: "teacherId",
      className: "hidden md:table-cell",
    },
    {
      header: "Subjects",
      accessor: "subjects",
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
  const renderRow = (item: TeacherList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 even:bg-slate-50 text-sm hover:bg-gray-100"
    >
      <td className="flex items-center gap-4 p-4">
        <Image
          src={item.img || "/noAvatar.png"}
          alt=""
          width={40}
          height={40}
          className="md:hidden xl:block w-10 h-10 rounded-full object-cover"
        />

        <div className="flex flex-col">
          <h3 className="font-semibold">{item.user.name}</h3>
          <p className="text-xs text-gray-500">
            {item.user.email}
          </p>
        </div>
      </td>

      <td className="hidden md:table-cell">
        {item.user.username}
      </td>

      <td className="hidden md:table-cell">
        {item.subjects.map((subject) => subject.name).join(", ")}
      </td>

      <td className="hidden md:table-cell">
        {item.phone}
      </td>

      <td className="hidden md:table-cell">
        {item.address}
      </td>

      <td>
        <div className="flex items-center gap-2">
          <Link href={`/dashboard/list/teachers/${item.id}`}>
            <button className="w-7 h-7 flex items-center justify-center rounded-full bg-myBrown">
              <Image
                src="/view.png"
                alt=""
                width={16}
                height={16}
              />
            </button>
          </Link>

          {role === "admin" && (
            <FormContainer
              table="teacher"
              type="delete"
              id={item.id}
            />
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
          All Teachers
        </h1>

        <div className="flex flex-col md:flex-row items-center gap-4 w-full md:w-auto">
          <TableSearch />

          <div className="flex items-center gap-4 self-end">
            <button className="w-8 h-8 flex items-center justify-center rounded-full bg-myBrown">
              <Image
                src="/filter.png"
                alt=""
                width={14}
                height={14}
              />
            </button>

            <button className="w-8 h-8 flex items-center justify-center rounded-full bg-myBrown">
              <Image
                src="/sort.png"
                alt=""
                width={14}
                height={14}
              />
            </button>

            {role === "admin" && (
              <FormContainer table="teacher" type="create" />
            )}
          </div>
        </div>
      </div>

      {/* LIST */}
      <Table
        columns={columns}
        renderRow={renderRow}
        data={data}
      />

      {/* PAGINATION */}
      <Pagination page={p} count={count} />
    </div>
  );
};

export default TeacherListPage;
