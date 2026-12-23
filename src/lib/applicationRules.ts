import { ApplicationStatus, Prisma, UserRole } from "@prisma/client";

export type StudentApplicationStatusFilter = ApplicationStatus | "ALL";

export type StudentApplicationFilters = {
  status: StudentApplicationStatusFilter;
  search: string;
};

export function buildStudentApplicationWhere(
  filters: StudentApplicationFilters
): Prisma.UserWhereInput {
  const conditions: Prisma.UserWhereInput[] =
    filters.status === "ALL"
      ? []
      : [{ applicationStatus: filters.status }];

  const searchTerms = filters.search.trim().split(/\s+/).filter(Boolean);
  const searchWhere: Prisma.UserWhereInput[] = searchTerms.map((term) => ({
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      { phone: { contains: term, mode: "insensitive" } },
      {
        student: {
          is: {
            OR: [
              { surname: { contains: term, mode: "insensitive" } },
              { otherName: { contains: term, mode: "insensitive" } },
              { phone: { contains: term, mode: "insensitive" } },
              {
                applicationReference: {
                  contains: term,
                  mode: "insensitive",
                },
              },
              { admissionNumber: { contains: term, mode: "insensitive" } },
            ],
          },
        },
      },
    ],
  }));
  conditions.push(...searchWhere);

  return {
    role: UserRole.STUDENT,
    ...(conditions.length > 0 ? { AND: conditions } : {}),
  };
}

export function getApplicationPageWindow(
  requestedPage: number,
  pageSize: number,
  total: number
) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, requestedPage), totalPages);

  return {
    page,
    totalPages,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

export function accountCanAuthenticate(account: {
  isActive: boolean;
  applicationStatus: ApplicationStatus;
} | null | undefined) {
  return Boolean(
    account?.isActive &&
      account.applicationStatus === ApplicationStatus.APPROVED
  );
}
