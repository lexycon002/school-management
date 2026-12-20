import { ActivityCategory } from "@prisma/client";
import { ActivityOutcome } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { activityLog } = vi.hoisted(() => ({
  activityLog: {
    count: vi.fn(),
    findMany: vi.fn(),
    groupBy: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  default: { activityLog },
}));

import {
  getActivityCentreData,
  getRecentActivities,
} from "./activityCentreService";
import { DEFAULT_ACTIVITY_CENTRE_FILTERS } from "./activityCentreRules";

describe("Activity Centre query service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activityLog.count.mockResolvedValue(1);
    activityLog.groupBy.mockResolvedValue([
      { category: ActivityCategory.ACADEMIC, _count: { _all: 1 } },
    ]);
    activityLog.findMany.mockImplementation(async (args: {
      where?: { actorId?: { not?: null } };
    }) => {
      if (args.where?.actorId?.not === null) return [];
      return [
        {
          id: "event-1",
          actorId: "admin-1",
          actorName: "School Admin",
          actorRole: "ADMIN",
          action: "academic.session.created",
          category: ActivityCategory.ACADEMIC,
          outcome: ActivityOutcome.SUCCESS,
          description: "Created an academic session.",
          entityType: "AcademicSession",
          entityId: "session-1",
          createdAt: new Date("2026-12-17T10:00:00.000Z"),
        },
      ];
    });
  });

  it("uses server-side filters and bounded pagination for results", async () => {
    const filters = {
      ...DEFAULT_ACTIVITY_CENTRE_FILTERS,
      page: 99,
      pageSize: 20,
      category: ActivityCategory.ACADEMIC,
      outcome: ActivityOutcome.SUCCESS,
    };

    const result = await getActivityCentreData(filters);

    expect(result.page).toBe(1);
    expect(result.total).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.categoryCounts[ActivityCategory.ACADEMIC]).toBe(1);
    expect(activityLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 20,
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            { category: ActivityCategory.ACADEMIC },
          ]),
        }),
        select: expect.not.objectContaining({ metadata: true }),
      })
    );
  });

  it("returns recent events in newest-first order with a bounded limit", async () => {
    const items = await getRecentActivities(999);

    expect(items[0]).toMatchObject({
      id: "event-1",
      actorName: "School Admin",
      category: ActivityCategory.ACADEMIC,
    });
    expect(activityLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 20,
      })
    );
  });
});
