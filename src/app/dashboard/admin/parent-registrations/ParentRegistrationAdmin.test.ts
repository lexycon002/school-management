// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ParentRegistrationAdmin from "./ParentRegistrationAdmin";
import {
  removeTrustedGuardianContact,
  reviewParentRegistration,
} from "@/lib/parentRegistrationAdminActions";

vi.mock("@/lib/parentRegistrationAdminActions", () => ({
  addTrustedGuardianContact: vi.fn(),
  removeTrustedGuardianContact: vi.fn(),
  reviewParentRegistration: vi.fn(),
}));

const registration = {
  id: "parent-request-1",
  fullName: "Ada Guardian",
  email: "ada@example.test",
  phone: "555-0101",
  address: "2 School Road",
  bloodType: "O+",
  status: "PENDING",
  verifiedAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  student: {
    admissionNumber: "FGCI/2026/0001",
    user: { name: "Sam Student" },
  },
};

const contact = {
  id: "contact-1",
  type: "EMAIL",
  value: "trusted@example.test",
  student: {
    admissionNumber: "FGCI/2026/0001",
    user: { name: "Sam Student" },
  },
};

describe("ParentRegistrationAdmin confirmations", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
      configurable: true,
      value: true,
    });
    vi.clearAllMocks();
    vi.mocked(reviewParentRegistration).mockResolvedValue({ success: true });
    vi.mocked(removeTrustedGuardianContact).mockResolvedValue({ success: true });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  const renderAdmin = async () => {
    await act(async () => {
      root.render(
        createElement(ParentRegistrationAdmin, {
          registrations: [registration],
          contacts: [contact],
        })
      );
    });
  };

  const button = (label: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (candidate) => candidate.textContent?.trim() === label
    );

  it("cancels a trusted-contact deletion without calling the removal action", async () => {
    await renderAdmin();
    await act(async () => {
      button("Remove")?.click();
    });

    expect(container.textContent).toContain("permanently remove");
    expect(container.textContent).toContain("trusted@example.test");
    await act(async () => {
      button("Cancel")?.click();
    });

    expect(removeTrustedGuardianContact).not.toHaveBeenCalled();
  });

  it("submits a parent registration approval exactly once after confirmation", async () => {
    await renderAdmin();
    await act(async () => {
      button("Approve")?.click();
    });
    expect(container.textContent).toContain("Approve Ada Guardian's parent registration?");
    expect(reviewParentRegistration).not.toHaveBeenCalled();

    await act(async () => {
      button("Approve registration")?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(reviewParentRegistration).toHaveBeenCalledOnce();
    expect(reviewParentRegistration).toHaveBeenCalledWith({
      requestId: registration.id,
      decision: "APPROVE",
      reviewNote: "",
    });
  });
});
