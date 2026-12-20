import { ActivityCategory, ActivityOutcome } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import type { ActivityCentreFilters } from "@/lib/activityCentreRules";
import {
  buildActivityLogWhere,
  getPageBounds,
} from "@/lib/activityCentreRules";
import prisma from "@/lib/prisma";

export type ActivityItem = {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  category: ActivityCategory;
  outcome: ActivityOutcome;
  description: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
};

export type ActivityCentreData = {
  items: ActivityItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  summary: {
    total: number;
    today: number;
    thisWeek: number;
  };
  categoryCounts: Record<ActivityCategory, number>;
  actors: Array<{
    id: string;
    name: string;
    role: string;
  }>;
  refreshedAt: string;
};

function toActivityItem(activity: {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  category: ActivityCategory;
  outcome: ActivityOutcome;
  description: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: Date;
}): ActivityItem {
  return {
    ...activity,
    createdAt: activity.createdAt.toISOString(),
  };
}

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

function startOfUtcWeek(date: Date): Date {
  const start = startOfUtcDay(date);
  const dayFromMonday = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - dayFromMonday);
  return start;
}

function withDateBoundary(
  base: Prisma.ActivityLogWhereInput,
  start: Date
): Prisma.ActivityLogWhereInput {
  return { AND: [base, { createdAt: { gte: start } }] };
}

export async function getActivityCentreData(
  filters: ActivityCentreFilters
): Promise<ActivityCentreData> {
  const now = new Date();
  const where = buildActivityLogWhere(filters);
  const todayStart = startOfUtcDay(now);
  const weekStart = startOfUtcWeek(now);
  const total = await prisma.activityLog.count({ where });
  const pageBounds = getPageBounds(filters.page, filters.pageSize, total);

  const [today, thisWeek, activities, categoryGroups, actorRows] =
    await Promise.all([
      prisma.activityLog.count({
        where: withDateBoundary(where, todayStart),
      }),
      prisma.activityLog.count({
        where: withDateBoundary(where, weekStart),
      }),
      prisma.activityLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: pageBounds.skip,
        take: pageBounds.take,
        select: {
          id: true,
          actorId: true,
          actorName: true,
          actorRole: true,
          action: true,
          category: true,
          outcome: true,
          description: true,
          entityType: true,
          entityId: true,
          createdAt: true,
        },
      }),
      prisma.activityLog.groupBy({
        by: ["category"],
        where: {},
        _count: { _all: true },
      }),
      prisma.activityLog.findMany({
        where: { actorId: { not: null } },
        distinct: ["actorId"],
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          actorId: true,
          actorName: true,
          actorRole: true,
        },
      }),
    ]);

  const categoryCounts: Record<ActivityCategory, number> = {
    [ActivityCategory.AUTHENTICATION]: 0,
    [ActivityCategory.USER_MANAGEMENT]: 0,
    [ActivityCategory.ADMISSIONS]: 0,
    [ActivityCategory.STUDENTS]: 0,
    [ActivityCategory.TEACHERS]: 0,
    [ActivityCategory.ACADEMIC]: 0,
    [ActivityCategory.ATTENDANCE]: 0,
    [ActivityCategory.RESULTS]: 0,
    [ActivityCategory.ASSIGNMENTS]: 0,
    [ActivityCategory.TIMETABLE]: 0,
    [ActivityCategory.ANNOUNCEMENTS]: 0,
    [ActivityCategory.PARENT_COMMUNICATION]: 0,
    [ActivityCategory.SYSTEM]: 0,
  };
  for (const group of categoryGroups) {
    categoryCounts[group.category] = group._count._all;
  }

  return {
    items: activities.map(toActivityItem),
    page: pageBounds.page,
    pageSize: pageBounds.pageSize,
    total,
    totalPages: pageBounds.totalPages,
    summary: { total, today, thisWeek },
    categoryCounts,
    actors: actorRows.flatMap((actor) =>
      actor.actorId
        ? [{ id: actor.actorId, name: actor.actorName, role: actor.actorRole }]
        : []
    ),
    refreshedAt: now.toISOString(),
  };
}

export async function getRecentActivities(limit = 6): Promise<ActivityItem[]> {
  const activities = await prisma.activityLog.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: Math.min(Math.max(1, limit), 20),
    select: {
      id: true,
      actorId: true,
      actorName: true,
      actorRole: true,
      action: true,
      category: true,
      outcome: true,
      description: true,
      entityType: true,
      entityId: true,
      createdAt: true,
    },
  });
  return activities.map(toActivityItem);
}
