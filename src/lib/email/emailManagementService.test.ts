import { beforeEach, describe, expect, it, vi } from "vitest";

const prisma = vi.hoisted(() => ({
  emailNotification: {
    count: vi.fn(),
    groupBy: vi.fn(),
    findMany: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({ default: prisma }));

import { EmailNotificationType, EmailNotificationStatus } from "@prisma/client";
import { getEmailNotificationManagementData } from "./emailManagementService";

describe("Admin email notification payload visibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.emailNotification.count.mockResolvedValue(1);
    prisma.emailNotification.groupBy.mockResolvedValue([]);
    prisma.emailNotification.findMany.mockResolvedValue([
      {
        id: "notification-1",
        recipientEmail: "parent@example.test",
        recipientName: "Parent",
        notificationType: EmailNotificationType.PARENT_REGISTRATION_OTP,
        subject: "Parent verification",
        templateId: "parent-registration-otp",
        status: EmailNotificationStatus.PENDING,
        providerMessageId: null,
        attemptCount: 0,
        lastError: null,
        nextRetryAt: null,
        acceptedAt: null,
        lastAttemptedAt: null,
        createdAt: new Date("2026-12-20T00:00:00.000Z"),
        isRetryable: true,
        payload: { code: "004201", ciphertext: "encrypted-data" },
      },
    ]);
  });

  it("does not return OTP payload data in Admin management results", async () => {
    const result = await getEmailNotificationManagementData({
      page: 1,
      recipient: "",
      status: "",
      type: "",
      from: "",
      to: "",
    });

    expect(result.rows[0]).not.toHaveProperty("payload");
    expect(JSON.stringify(result.rows[0])).not.toContain("004201");
    expect(JSON.stringify(result.rows[0])).not.toContain("encrypted-data");
    expect(result.rows[0].details).toEqual([
      {
        label: "Payload",
        value: "Encrypted verification data is not displayed.",
      },
    ]);
  });
});
