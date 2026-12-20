import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/studentPlacementBaselineActions", () => ({
  executeBaselineBatchAction: vi.fn(),
  loadBaselineCandidatesAction: vi.fn(),
  loadBaselineManagementAction: vi.fn(),
  loadBaselineReportAction: vi.fn(),
  prepareBaselineAction: vi.fn(),
  revalidateBaselineCandidateAction: vi.fn(),
  searchApprovedBaselineStudentsAction: vi.fn(),
}));

import StudentPlacementBaselineManager from "./StudentPlacementBaselineManager";

describe("Student Placement Baseline manager", () => {
  it("keeps all existing baseline method options visible in an empty state", () => {
    vi.stubGlobal("React", React);
    const markup = renderToStaticMarkup(
      React.createElement(StudentPlacementBaselineManager, {
        initialManagement: { activeSession: null, runs: [] },
        selectors: { grades: [], classes: [] },
        initialReport: null,
        initialCandidates: null,
      })
    );

    expect(markup).toContain('<option value="INDIVIDUAL">Individual student</option>');
    expect(markup).toContain('<option value="CLASS">Bulk by class</option>');
    expect(markup).toContain('<option value="GRADE">Bulk by grade</option>');
    expect(markup).toMatch(
      /<option value="ALL"[^>]*>All approved students<\/option>/
    );
    expect(markup).not.toContain("100%");
  });
});
