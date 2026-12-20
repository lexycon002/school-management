
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import ResultForm from "@/components/forms/ResultForm";
import { getResultEntryOptions } from "@/lib/assessmentResultActions";
import prisma from "@/lib/prisma";
import { ITEM_PER_PAGE } from "@/lib/settings";
import { Prisma } from "@prisma/client";
import Image from "next/image";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";

type ResultList = {
  id: number;
  title: string;
  studentName: string;
  studentSurname: string;
  teacherName: string;
  teacherSurname: string;
  score: number;
  className: string;
  startTime: Date;
  academicSessionName: string | null;
  gradingScaleName: string | null;
  gradeCode: string | null;
  gradeInterpretation: string | null;
};

const ResultListPage = async ({
  searchParams,
}: {
  searchParams: Promise<{
    [key: string]: string | string[] | undefined;
  }>;
}) => {
  const session = await getServerSession(authOptions);
  const role = session?.user?.role;
  const currentUserId = session?.user?.id;

  const params = await searchParams;
  const { page, ...queryParams } = params;

  const p = page
    ? parseInt(Array.isArray(page) ? page[0] : page)
    : 1;

  // URL PARAMS CONDITION
  const query: Prisma.ResultWhereInput = {};
  const searchConditions: Prisma.ResultWhereInput[] = [];

  for (const [key, value] of Object.entries(queryParams)) {
    if (!value) continue;

    const val = Array.isArray(value) ? value[0] : value;

    switch (key) {
      case "studentId":
        query.studentId = val;
        break;

      case "search":
        searchConditions.push({
          OR: [
            {
              exam: {
                is: {
                  title: {
                    contains: val,
                    mode: "insensitive",
                  },
                },
              },
            },
            {
              assignment: {
                is: {
                  title: {
                    contains: val,
                    mode: "insensitive",
                  },
                },
              },
            },
            {
              student: {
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
            {
              student: {
                is: {
                  surname: {
                    contains: val,
                    mode: "insensitive",
                  },
                },
              },
            },
          ],
        });
        break;
    }
  }

  // ROLE CONDITIONS
  const roleConditions: Prisma.ResultWhereInput[] = [];

  switch (role) {
    case "admin":
      break;

    case "teacher":
      if (currentUserId) {
        roleConditions.push({
          OR: [
            {
              exam: {
                is: {
                  lesson: {
                    is: {
                      teacher: {
                        is: {
                          userId: currentUserId,
                        },
                      },
                    },
                  },
                },
              },
            },
            {
              assignment: {
                is: {
                  lesson: {
                    is: {
                      teacher: {
                        is: {
                          userId: currentUserId,
                        },
                      },
                    },
                  },
                },
              },
            },
          ],
        });
      }
      break;

    case "student":
      if (currentUserId) {
        roleConditions.push({
          student: {
            is: {
              userId: currentUserId,
            },
          },
        });
      }
      break;

    case "parent":
      if (currentUserId) {
        roleConditions.push({
          student: {
            is: {
              parents: { some: { userId: currentUserId } },
              user: { isActive: true, applicationStatus: "APPROVED" },
            },
          },
        });
      } else {
        roleConditions.push({
          student: {
            is: {
              parents: { some: { userId: "" } },
              user: { isActive: true, applicationStatus: "APPROVED" },
            },
          },
        });
      }
      break;
  }

  query.AND = [...searchConditions, ...roleConditions];

  const [dataRes, count] = await prisma.$transaction([
    prisma.result.findMany({
      where: query,
      include: {
        academicSession: { select: { name: true } },
        student: {
          include: {
            user: {
              select: {
                name: true,
              },
            },
          },
        },
        exam: {
          include: {
            lesson: {
              select: {
                class: {
                  select: {
                    name: true,
                  },
                },
                teacher: {
                  include: {
                    user: {
                      select: {
                        name: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        assignment: {
          include: {
            lesson: {
              select: {
                class: {
                  select: {
                    name: true,
                  },
                },
                teacher: {
                  include: {
                    user: {
                      select: {
                        name: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      take: ITEM_PER_PAGE,
      skip: ITEM_PER_PAGE * (p - 1),
      orderBy: { id: "desc" },
    }),

    prisma.result.count({
      where: query,
    }),
  ]);

  const data = dataRes.flatMap((item): ResultList[] => {
    const assessment = item.exam ?? item.assignment;
    if (!assessment) {
      return [];
    }

    return [{
      id: item.id,
      title: assessment.title,
      studentName: item.student.user.name ?? "Student",
      studentSurname: item.student.surname,
      teacherName: assessment.lesson.teacher.user.name ?? "",
      teacherSurname: assessment.lesson.teacher.surname ?? "",
      score: item.score,
      className: assessment.lesson.class.name,
      startTime: item.exam?.startTime ?? item.assignment!.startDate,
      academicSessionName: item.academicSession?.name ?? null,
      gradingScaleName: item.gradingScaleNameSnapshot,
      gradeCode: item.gradeCodeSnapshot,
      gradeInterpretation: item.gradeInterpretationSnapshot,
    }];
  });
  const resultEntryOptions =
    role === "admin" || role === "teacher"
      ? await getResultEntryOptions()
      : null;

  // TABLE COLUMNS
  const columns = [
    { header: "Title", accessor: "title" },
    { header: "Student", accessor: "student" },
    {
      header: "Score",
      accessor: "score",
      className: "hidden md:table-cell",
    },
    {
      header: "Grade",
      accessor: "grade",
      className: "hidden md:table-cell",
    },
    {
      header: "Interpretation",
      accessor: "interpretation",
      className: "hidden lg:table-cell",
    },
    {
      header: "Session",
      accessor: "session",
      className: "hidden xl:table-cell",
    },
    {
      header: "Teacher",
      accessor: "teacher",
      className: "hidden md:table-cell",
    },
    {
      header: "Class",
      accessor: "class",
      className: "hidden md:table-cell",
    },
    {
      header: "Date",
      accessor: "date",
      className: "hidden md:table-cell",
    },
  ];

  // ROW RENDERER
  const renderRow = (item: ResultList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 even:bg-slate-50 text-sm hover:bg-secondary"
    >
      <td className="flex items-center gap-4 p-4">
        {item.title}
      </td>

      <td>
        {item.studentName} {item.studentSurname}
      </td>

      <td className="hidden md:table-cell">
        {item.score}
      </td>

      <td className="hidden md:table-cell">{item.gradeCode ?? "—"}</td>

      <td className="hidden lg:table-cell">
        {item.gradeInterpretation ?? "Legacy result"}
      </td>

      <td className="hidden xl:table-cell">
        {item.academicSessionName ?? "Not assigned"}
        {item.gradingScaleName ? ` · ${item.gradingScaleName}` : ""}
      </td>

      <td className="hidden md:table-cell">
        {item.teacherName} {item.teacherSurname}
      </td>

      <td className="hidden md:table-cell">
        {item.className}
      </td>

      <td className="hidden md:table-cell">
        {new Intl.DateTimeFormat("en-US").format(item.startTime)}
      </td>

    </tr>
  );

  return (
    <div className="m-4 flex-1 space-y-5 rounded-xl bg-slate-50 p-4 sm:p-6">
      {resultEntryOptions && (
        <ResultForm options={resultEntryOptions} />
      )}
      {/* TOP */}
      <div className="flex items-center justify-between">
        <h1 className="hidden md:block text-lg font-semibold">
          All Results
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

export default ResultListPage;
