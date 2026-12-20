import { authOptions } from "@/lib/authOptions"
import prisma from "@/lib/prisma"
import { getServerSession } from "next-auth"    
import { Prisma } from "@prisma/client"
import { teacherAssignedClassScope } from "@/lib/authorization";
import Link from "next/link";
`import { authOptions } from "@/lib/authOptions"`

const Announcements = async () => {     
  const session = await getServerSession(authOptions)
  const userId = session?.user?.id
  const role = session?.user?.role

  let classScope: Prisma.ClassWhereInput | undefined

  if (userId) {
    switch (role) {
      case "teacher":
        classScope = teacherAssignedClassScope(userId)
        break
      case "student":
        classScope = {
          students: {
            some: {
              userId,
              user: { isActive: true, applicationStatus: "APPROVED" },
            },
          },
        }
        break
      case "parent":
        classScope = {
          students: {
            some: {
              parents: { some: { userId } },
              user: { isActive: true, applicationStatus: "APPROVED" },
            },
          },
        }
        break
    }
  }

  const where: Prisma.AnnouncementWhereInput = {}

  if (role !== "admin") {
    where.OR = [
      { classId: null },
      ...(classScope ? [{ class: classScope }] : []),
    ]
  }

  const data = await prisma.announcement.findMany({
    take: 3,
    orderBy: { date: "desc" },
    where,
  })

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Announcements</h1>
        <Link
          href="/dashboard/list/announcements"
          className="text-sm font-medium text-sky-700 hover:text-sky-900"
        >
          View all
        </Link>
      </div>
      <div className="flex flex-col gap-4 mt-4">
        {data[0] && (
          <div className="bg-primary rounded-md p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">{data[0].title}</h2>
              <span className="text-xs text-black bg-white rounded-md px-1 py-1">
                {new Intl.DateTimeFormat("en-GB").format(data[0].date)}
              </span>
            </div>
            <p className="text-sm text-white mt-1">{data[0].description}</p>
          </div>
        )}
        {data[1] && (
          <div className="bg-myBrown rounded-md p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">{data[1].title}</h2>
              <span className="text-xs text-black bg-white rounded-md px-1 py-1">
                {new Intl.DateTimeFormat("en-GB").format(data[1].date)}
              </span>
            </div>
            <p className="text-sm text-white mt-1">{data[1].description}</p>
          </div>
        )}
        {data[2] && (
          <div className="bg-secondary rounded-md p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">{data[2].title}</h2>
              <span className="text-xs text-black bg-white rounded-md px-1 py-1">
                {new Intl.DateTimeFormat("en-GB").format(data[2].date)}
              </span>
            </div>
            <p className="text-sm text-white mt-1">{data[2].description}</p>
          </div>
        )}
      </div>
    </section>
  )
}

export default Announcements
