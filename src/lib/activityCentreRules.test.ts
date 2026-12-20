import { describe, expect, it } from "vitest";
import {
  buildActivityLogWhere,
  getPageBounds,
  parseActivityCentreFilters,
} from "./activityCentreRules";

describe("Activity Centre query rules", () => {
  it("combines category, actor role, text and inclusive date filters", () => {
    const parsed = parseActivityCentreFilters({
      category: "ACADEMIC",
      actorRole: "ADMIN",
      search: "session",
      startDate: "2026-09-01",
      endDate: "2026-09-30",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const where = buildActivityLogWhere(parsed.data);
    expect(where).toMatchObject({
      AND: expect.arrayContaining([
        { category: "ACADEMIC" },
        { actorRole: "ADMIN" },
        { createdAt: { gte: new Date("2026-09-01T00:00:00.000Z"), lt: new Date("2026-10-01T00:00:00.000Z") } },
        {
          OR: expect.arrayContaining([
            { description: { contains: "session", mode: "insensitive" } },
          ]),
        },
      ]),
    });
  });

  it("rejects malformed or reversed date ranges", () => {
    expect(
      parseActivityCentreFilters({
        startDate: "2026-09-31",
      }).success
    ).toBe(false);
    expect(
      parseActivityCentreFilters({
        startDate: "2026-10-01",
        endDate: "2026-09-30",
      }).success
    ).toBe(false);
  });

  it("clamps pagination and prevents oversized page requests", () => {
    expect(getPageBounds(20, 20, 41)).toEqual({
      page: 3,
      pageSize: 20,
      skip: 40,
      take: 20,
      totalPages: 3,
    });
    expect(getPageBounds(999, 100, 4).page).toBe(1);
    expect(parseActivityCentreFilters({ pageSize: 500 }).success).toBe(false);
  });
});
