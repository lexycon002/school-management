import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getActiveAccount, getPageData, getReport, getCandidates } = vi.hoisted(
  () => ({
    getActiveAccount: vi.fn(),
    getPageData: vi.fn(),
    getReport: vi.fn(),
    getCandidates: vi.fn(),
  })
);

vi.mock("@/lib/authorization", () => ({ getActiveAccount }));
vi.mock("@/lib/studentPlacementService", () => ({
  getStudentPlacementBaselineCandidates: getCandidates,
  getStudentPlacementBaselinePageData: getPageData,
  getStudentPlacementBaselineReport: getReport,
}));
vi.mock("@/components/admin/StudentPlacementBaselineManager", () => ({
  default: () => null,
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`Redirected to ${path}`);
  },
}));

import StudentPlacementBaselinePage from "./page";

describe("Student Placement Baseline page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("React", React);
    getActiveAccount.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    getPageData.mockResolvedValue({
      management: {
        activeSession: {
          id: "session-1",
          name: "2026/2027",
          startDate: "2026-09-01",
          endDate: "2027-07-31",
        },
        runs: [],
      },
      selectors: { grades: [], classes: [] },
    });
  });

  it("renders the management page with no students or existing runs", async () => {
    const element = await StudentPlacementBaselinePage();

    expect(element.props).toMatchObject({
      initialManagement: {
        activeSession: { id: "session-1" },
        runs: [],
      },
      selectors: { grades: [], classes: [] },
      initialReport: null,
      initialCandidates: null,
    });
    expect(getPageData).toHaveBeenCalledTimes(1);
    expect(getReport).not.toHaveBeenCalled();
    expect(getCandidates).not.toHaveBeenCalled();
  });

  it("keeps the existing Admin-only page authorization", async () => {
    getActiveAccount.mockResolvedValueOnce({ id: "student-1", role: "STUDENT" });

    await expect(StudentPlacementBaselinePage()).rejects.toThrow(
      "Redirected to /dashboard/student"
    );
    expect(getPageData).not.toHaveBeenCalled();
  });
});
