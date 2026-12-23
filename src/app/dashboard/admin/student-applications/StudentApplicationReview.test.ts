// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentApplicationReview from "./StudentApplicationReview";
import {
  listStudentVerificationPage,
  reviewStudentApplication,
  type StudentVerificationPageData,
} from "@/lib/applicationActions";

vi.mock("@/lib/applicationActions", () => ({
  editStudentApplication: vi.fn(),
  listStudentVerificationPage: vi.fn(),
  reviewStudentApplication: vi.fn(),
}));

const applicant: StudentVerificationPageData["applications"][number] = {
  id: "student-1",
  name: "Ada",
  email: "ada@example.test",
  phone: "555-0100",
  applicationStatus: "PENDING",
  isActive: false,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  reviewedAt: null,
  reviewNote: null,
  reviewedBy: null,
  student: {
    id: "student-record-1",
    applicationReference: "STU-2026-000001",
    admissionNumber: null,
    surname: "Student",
    otherName: null,
    phone: "555-0100",
    birthday: new Date("2014-04-02T00:00:00Z"),
    sex: "FEMALE",
    address: "1 School Road",
    classId: 30,
    gradeId: 3,
    class: { id: 30, name: "JSS3 Blue", gradeId: 3, isActive: true },
    grade: { id: 3, level: 3, displayName: "JSS3", isActive: true },
  },
};

const pageData: StudentVerificationPageData = {
  applications: [applicant],
  classes: [{ id: 30, name: "JSS3 Blue", gradeId: 3 }],
  page: 1,
  pageSize: 20,
  total: 1,
  totalPages: 1,
  summary: { total: 1, pending: 1, approved: 0, rejected: 0, inconsistent: 0 },
};

describe("StudentApplicationReview confirmations", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
      configurable: true,
      value: true,
    });
    vi.clearAllMocks();
    vi.mocked(reviewStudentApplication).mockResolvedValue({ success: true });
    vi.mocked(listStudentVerificationPage).mockResolvedValue({
      success: true,
      data: pageData,
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  const renderReview = async () => {
    await act(async () => {
      root.render(
        createElement(StudentApplicationReview, {
          initialData: pageData,
          initialError: "",
        })
      );
    });
  };

  const button = (label: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (candidate) => candidate.textContent?.trim() === label
    );

  it("shows assignment context, cancels without reviewing, and accepts once", async () => {
    await renderReview();
    await act(async () => {
      button("Approve")?.click();
    });

    expect(container.textContent).toContain("Approve Ada Student?");
    expect(container.textContent).toContain("Requested assignment: Grade JSS3");
    expect(container.textContent).toContain("Verified assignment: Grade JSS3 — JSS3 Blue");
    expect(reviewStudentApplication).not.toHaveBeenCalled();

    await act(async () => {
      button("Cancel")?.click();
    });
    expect(reviewStudentApplication).not.toHaveBeenCalled();

    await act(async () => {
      button("Approve")?.click();
    });
    await act(async () => {
      button("Approve application")?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(reviewStudentApplication).toHaveBeenCalledOnce();
    expect(reviewStudentApplication).toHaveBeenCalledWith({
      userId: applicant.id,
      decision: "APPROVE",
      reviewNote: "",
      assignmentReviewed: true,
      requestedClassId: 30,
      requestedGradeId: 3,
      verifiedClassId: 30,
    });
  });
});
