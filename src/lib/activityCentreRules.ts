import { ActivityCategory, UserRole } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  });

const optionalDate = z.union([dateSchema, z.literal("")]).optional();

const activityFilterSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(10).max(100).default(20),
    search: z.string().trim().max(100).default(""),
    category: z.union([z.nativeEnum(ActivityCategory), z.literal("")]).optional(),
    actorId: z.string().max(64).optional(),
    actorRole: z.union([z.nativeEnum(UserRole), z.literal("")]).optional(),
    startDate: optionalDate,
    endDate: optionalDate,
  })
  .superRefine((filters, context) => {
    if (
      filters.startDate &&
      filters.endDate &&
      filters.startDate !== "" &&
      filters.endDate !== "" &&
      filters.startDate > filters.endDate
    ) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date must be on or after start date.",
      });
    }
  });

export type ActivityCentreFilters = z.infer<typeof activityFilterSchema>;

export const DEFAULT_ACTIVITY_CENTRE_FILTERS: ActivityCentreFilters = {
  page: 1,
  pageSize: 20,
  search: "",
  category: "",
  actorId: "",
  actorRole: "",
  startDate: "",
  endDate: "",
};

export function parseActivityCentreFilters(input: unknown) {
  return activityFilterSchema.safeParse(input);
}

export function buildActivityLogWhere(
  filters: ActivityCentreFilters
): Prisma.ActivityLogWhereInput {
  const and: Prisma.ActivityLogWhereInput[] = [];

  if (filters.category) {
    and.push({ category: filters.category });
  }
  if (filters.actorId) {
    and.push({ actorId: filters.actorId });
  }
  if (filters.actorRole) {
    and.push({ actorRole: filters.actorRole });
  }

  const createdAt: Prisma.DateTimeFilter = {};
  if (filters.startDate) {
    createdAt.gte = new Date(`${filters.startDate}T00:00:00.000Z`);
  }
  if (filters.endDate) {
    const exclusiveEnd = new Date(`${filters.endDate}T00:00:00.000Z`);
    exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
    createdAt.lt = exclusiveEnd;
  }
  if (Object.keys(createdAt).length > 0) {
    and.push({ createdAt });
  }

  if (filters.search) {
    and.push({
      OR: [
        { actorName: { contains: filters.search, mode: "insensitive" } },
        { action: { contains: filters.search, mode: "insensitive" } },
        { description: { contains: filters.search, mode: "insensitive" } },
        { entityType: { contains: filters.search, mode: "insensitive" } },
        { entityId: { contains: filters.search, mode: "insensitive" } },
      ],
    });
  }

  return and.length ? { AND: and } : {};
}

export function getPageBounds(page: number, pageSize: number, total: number) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);

  return {
    page: currentPage,
    pageSize,
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
    totalPages,
  };
}
