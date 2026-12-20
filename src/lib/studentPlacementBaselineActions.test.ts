import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireActiveAccount,
  prepareStudentPlacementBaseline,
  executeStudentPlacementBaselineBatch,
} = vi.hoisted(() => ({
  requireActiveAccount: vi.fn(),
  prepareStudentPlacementBaseline: vi.fn(),
  executeStudentPlacementBaselineBatch: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/authorization", () => ({ requireActiveAccount }));
vi.mock("@/lib/studentPlacementService", () => ({
  StudentPlacementServiceError: class StudentPlacementServiceError extends Error {},
  executeStudentPlacementBaselineBatch,
  getStudentPlacementBaselineCandidates: vi.fn(),
  getStudentPlacementBaselineManagementData: vi.fn(),
  getStudentPlacementBaselineReport: vi.fn(),
  getStudentPlacementBaselineSelectors: vi.fn(),
  prepareStudentPlacementBaseline,
  revalidateBaselineCandidate: vi.fn(),
  searchApprovedBaselineStudents: vi.fn(),
}));

import {
  executeBaselineBatchAction,
  prepareBaselineAction,
} from "./studentPlacementBaselineActions";

describe("Student Placement Baseline Admin actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not prepare a snapshot for an unauthorized user", async () => {
    requireActiveAccount.mockRejectedValueOnce(new Error("unauthorized"));
    await expect(prepareBaselineAction({ cutoverDate: "2026-09-01" })).rejects.toThrow(
      "unauthorized"
    );
    expect(prepareStudentPlacementBaseline).not.toHaveBeenCalled();
  });

  it("does not execute placement creation for an unauthorized user", async () => {
    requireActiveAccount.mockRejectedValueOnce(new Error("unauthorized"));
    await expect(
      executeBaselineBatchAction({
        runId: "run-id",
        cutoverDate: "2026-09-01",
        confirmed: true,
      })
    ).rejects.toThrow("unauthorized");
    expect(executeStudentPlacementBaselineBatch).not.toHaveBeenCalled();
  });

  it("requires the Admin check on every independently invoked action", async () => {
    requireActiveAccount.mockResolvedValue({
      id: "admin-id",
      role: "ADMIN",
    });
    prepareStudentPlacementBaseline.mockResolvedValue({ eligible: 0 });
    await prepareBaselineAction({
      cutoverDate: "2026-09-01",
      method: "ALL",
    });
    expect(requireActiveAccount).toHaveBeenCalledWith(["ADMIN"]);
  });
});
