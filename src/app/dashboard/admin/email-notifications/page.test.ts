import { beforeEach, describe, expect, it, vi } from "vitest";

const { getActiveAccount, getManagementData, redirect } = vi.hoisted(() => ({
  getActiveAccount: vi.fn(),
  getManagementData: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("@/lib/authorization", () => ({ getActiveAccount }));
vi.mock("@/lib/email/emailManagementService", () => ({
  getEmailNotificationManagementData: getManagementData,
  parseEmailNotificationFilters: vi.fn((filters) => filters),
}));
vi.mock("next/navigation", () => ({ redirect }));

import EmailNotificationsPage from "./page";

describe("Admin email notification page access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects unauthenticated and non-Admin accounts before reading notifications", async () => {
    getActiveAccount.mockResolvedValueOnce(null);
    await expect(
      EmailNotificationsPage({ searchParams: Promise.resolve({}) })
    ).rejects.toThrow("redirect:/sign-in");

    getActiveAccount.mockResolvedValueOnce({
      role: "TEACHER",
    });
    await expect(
      EmailNotificationsPage({ searchParams: Promise.resolve({}) })
    ).rejects.toThrow("redirect:/dashboard/teacher");
    expect(getManagementData).not.toHaveBeenCalled();
  });
});
