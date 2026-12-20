
import FormContainer from "@/components/FormContainer";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import prisma from "@/lib/prisma";
import { ITEM_PER_PAGE } from "@/lib/settings";
import { Parent, Prisma, Student } from "@prisma/client";
import Image from "next/image";

import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";

type ParentList = Parent & {
  user: {
    name: string;
    email: string | null;
    username: string;
  };
  students: (Student & {
    user: {
      name: string;
    };
  })[];
};

const ParentListPage = async ({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) => {
  const session = (await getServerSession(authOptions)) as any;
  const role = session?.user?.role;

  const params = (await searchParams) || {};
  const { page, ...queryParams } = params;

  const p = page ? parseInt(Array.isArray(page) ? page[0] : page) : 1;

  // URL PARAMS CONDITION
  const query: Prisma.ParentWhereInput = {};

  for (const [key, value] of Object.entries(queryParams)) {
    if (!value) continue;

    const val = Array.isArray(value) ? value[0] : value;

    switch (key) {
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
            user: {
              is: {
                email: {
                  contains: val,
                  mode: "insensitive",
                },
              },
            },
          },
          {
            phone: {
              contains: val,
              mode: "insensitive",
            },
          },
        ];
        break;
    }
  }

  const [data, count] = await prisma.$transaction([
    prisma.parent.findMany({
      where: query,
      include: {
        user: {
          select: {
            name: true,
            email: true,
            username: true,
          },
        },
        students: {
          include: {
            user: {
              select: {
                name: true,
              },
            },
          },
        },
      },
      take: ITEM_PER_PAGE,
      skip: ITEM_PER_PAGE * (p - 1),
    }),

    prisma.parent.count({
      where: query,
    }),
  ]);

  const columns = [
    { header: "Info", accessor: "info" },
    {
      header: "Student Names",
      accessor: "students",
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

  const renderRow = (item: ParentList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 even:bg-slate-50 text-sm hover:bg-gray-100"
    >
      <td className="flex items-center gap-4 p-4">
        <div className="flex flex-col">
          <h3 className="font-semibold">{item.user.name}</h3>
          <p className="text-xs text-gray-500">
            {item.user.email || "-"}
          </p>
        </div>
      </td>

      <td className="hidden md:table-cell">
        {item.students.map((student) => student.user.name).join(", ")}
      </td>

      <td className="hidden lg:table-cell">{item.phone}</td>

      <td className="hidden lg:table-cell">{item.address}</td>

      <td>
        <div className="flex items-center gap-2">
          {role === "admin" && (
            <>
              <FormContainer table="parent" type="update" data={item} />
              <FormContainer table="parent" type="delete" id={item.id} />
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
          All Parents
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

export default ParentListPage;
