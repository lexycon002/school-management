import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sendTransactionalEmail } = vi.hoisted(() => ({
  sendTransactionalEmail: vi.fn(),
}));

vi.mock("./brevoClient", () => ({ sendTransactionalEmail }));

import { EmailNotificationType } from "@prisma/client";
import { encryptParentOtpPayload } from "./emailPayloadCrypto";
import { deliverEmailNotification } from "./emailService";

describe("parent OTP email delivery", () => {
  beforeEach(() => {
    vi.stubEnv("PARENT_REGISTRATION_SECRET", "test-only-registration-secret-long-enough");
    vi.stubEnv("BREVO_API_KEY", "test-api-key");
    vi.stubEnv("EMAIL_FROM", "school@example.test");
    vi.stubEnv("EMAIL_FROM_NAME", "Federal Government College, Ijanikin");
    vi.stubEnv("EMAIL_REPLY_TO", "reply@example.test");
    vi.stubEnv("SCHOOL_EMAIL", "school@example.test");
    vi.stubEnv("SCHOOL_NAME", "Federal Government College, Ijanikin");
    sendTransactionalEmail.mockReset();
    sendTransactionalEmail.mockResolvedValue("brevo-message-id");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("can retry the same encrypted OTP payload while its original expiry is valid", async () => {
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const payload = encryptParentOtpPayload({
      code: "004201",
      otpHash: "one-way-digest",
      expiresAt,
    });
    const notification = {
      recipientEmail: "parent@example.test",
      recipientName: "Parent",
      notificationType: EmailNotificationType.PARENT_REGISTRATION_OTP,
      templateId: "parent-registration-otp",
      payload,
    };

    await deliverEmailNotification(notification);
    await deliverEmailNotification(notification);

    expect(sendTransactionalEmail).toHaveBeenCalledTimes(2);
    const firstEmail = sendTransactionalEmail.mock.calls[0][1];
    const retryEmail = sendTransactionalEmail.mock.calls[1][1];
    expect(firstEmail.textContent).toContain("004201");
    expect(retryEmail.textContent).toContain("004201");
    expect(retryEmail.textContent).toBe(firstEmail.textContent);
  });

  it("does not send an expired OTP", async () => {
    const payload = encryptParentOtpPayload({
      code: "004201",
      otpHash: "one-way-digest",
      expiresAt: new Date(Date.now() - 1_000).toISOString(),
    });

    await expect(
      deliverEmailNotification({
        recipientEmail: "parent@example.test",
        recipientName: "Parent",
        notificationType: EmailNotificationType.PARENT_REGISTRATION_OTP,
        templateId: "parent-registration-otp",
        payload,
      })
    ).rejects.toThrow("The parent verification code has expired.");
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it("does not send a notification to an invalid stored recipient address", async () => {
    await expect(
      deliverEmailNotification({
        recipientEmail: "not-an-email",
        recipientName: "Parent",
        notificationType: EmailNotificationType.PARENT_REGISTRATION_OTP,
        templateId: "parent-registration-otp",
        payload: {},
      })
    ).rejects.toThrow("Recipient email address is missing or invalid");
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });
});
