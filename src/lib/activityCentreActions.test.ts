import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveAccount, getActivityCentreData, getRecentActivities } =
  vi.hoisted(() => ({
    requireActiveAccount: vi.fn(),
    getActivityCentreData: vi.fn(),
    getRecentActivities: vi.fn(),
  }));

vi.mock("@/lib/authorization", () => ({ requireActiveAccount }));
vi.mock("@/lib/activityCentreService", () => ({
  getActivityCentreData,
  getRecentActivities,
}));

import {
  loadActivityCentreAction,
  loadRecentActivityAction,
} from "./activityCentreActions";

describe("Activity Centre actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks unauthorized activity queries before reaching the data service", async () => {
    requireActiveAccount.mockRejectedValueOnce(new Error("unauthorized"));

    await expect(loadActivityCentreAction({})).rejects.toThrow("unauthorized");
    expect(getActivityCentreData).not.toHaveBeenCalled();
  });

  it("authorizes each recent activity request as Admin", async () => {
    requireActiveAccount.mockResolvedValueOnce({ id: "admin-1", role: "ADMIN" });
    getRecentActivities.mockResolvedValueOnce([]);

    await expect(loadRecentActivityAction()).resolves.toEqual([]);
    expect(requireActiveAccount).toHaveBeenCalledWith(["ADMIN"]);
    expect(getRecentActivities).toHaveBeenCalledWith(6);
  });

  it("rejects invalid filters before querying activities", async () => {
    requireActiveAccount.mockResolvedValueOnce({ id: "admin-1", role: "ADMIN" });

    const result = await loadActivityCentreAction({
      startDate: "2026-10-01",
      endDate: "2026-09-01",
    });

    expect(result).toMatchObject({ success: false });
    expect(getActivityCentreData).not.toHaveBeenCalled();
  });
});
