// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TeacherApplicationReview from "./TeacherApplicationReview";
import {
  bulkReviewTeacherApplications,
  reviewTeacherApplication,
} from "@/lib/applicationActions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/lib/applicationActions", () => ({
  bulkReviewTeacherApplications: vi.fn(),
  reviewTeacherApplication: vi.fn(),
}));

const applicant = {
  id: "teacher-1",
  name: "Ada Teacher",
  email: "ada@example.test",
  phone: null,
  applicationStatus: "PENDING" as const,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  reviewedAt: null,
  reviewNote: null,
  reviewedBy: null,
};

describe("TeacherApplicationReview confirmations", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
      configurable: true,
      value: true,
    });
    vi.clearAllMocks();
    vi.mocked(reviewTeacherApplication).mockResolvedValue({ success: true });
    vi.mocked(bulkReviewTeacherApplications).mockResolvedValue({ success: true });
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
        createElement(TeacherApplicationReview, {
          pending: [applicant],
          history: [],
        })
      );
    });
  };

  const button = (label: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (candidate) => candidate.textContent?.trim() === label
    );

  it("does not reject when cancelled", async () => {
    await renderReview();
    const note = container.querySelector<HTMLInputElement>(
      `#teacher-note-${applicant.id}`
    );
    if (!note) throw new Error("Teacher review note input was not rendered.");
    note.value = "Incomplete references";
    await act(async () => {
      button("Reject")?.click();
    });
    expect(container.textContent).toContain("Reject Ada Teacher's application?");
    expect(container.textContent).toContain("will be rejected");

    await act(async () => {
      button("Cancel")?.click();
    });

    expect(reviewTeacherApplication).not.toHaveBeenCalled();
  });

  it("rejects only after acceptance and preserves the supplied reason", async () => {
    await renderReview();
    const note = container.querySelector<HTMLInputElement>(
      `#teacher-note-${applicant.id}`
    );
    if (!note) throw new Error("Teacher review note input was not rendered.");
    note.value = "Incomplete references";

    await act(async () => {
      button("Reject")?.click();
    });
    expect(container.textContent).toContain("Incomplete references");
    expect(reviewTeacherApplication).not.toHaveBeenCalled();

    await act(async () => {
      button("Reject application")?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(reviewTeacherApplication).toHaveBeenCalledOnce();
    expect(reviewTeacherApplication).toHaveBeenCalledWith({
      userId: applicant.id,
      decision: "REJECT",
      reviewNote: "Incomplete references",
    });
  });

  it("approves only after acceptance and submits exactly once", async () => {
    await renderReview();
    await act(async () => {
      button("Approve")?.click();
    });
    expect(reviewTeacherApplication).not.toHaveBeenCalled();

    await act(async () => {
      button("Approve application")?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(reviewTeacherApplication).toHaveBeenCalledOnce();
    expect(reviewTeacherApplication).toHaveBeenCalledWith({
      userId: applicant.id,
      decision: "APPROVE",
      reviewNote: "",
    });
  });
});
