import { EmailNotificationType } from "@prisma/client";
import { sendTransactionalEmail } from "./brevoClient";
import { getEmailConfiguration, isEmailAddress } from "./emailConfiguration";
import { decryptParentOtpPayload } from "./emailPayloadCrypto";
import { renderEmailTemplate } from "./emailTemplates";
import type { EmailTemplateId } from "./emailTypes";
import type { Prisma } from "@prisma/client";
import { EmailDeliveryError } from "./emailTypes";

export async function deliverEmailNotification(notification: {
  recipientEmail: string;
  recipientName: string | null;
  notificationType: EmailNotificationType;
  templateId: string;
  payload: Prisma.JsonValue;
}) {
  if (!isEmailAddress(notification.recipientEmail)) {
    throw new EmailDeliveryError(
      "Recipient email address is missing or invalid; the message was not sent.",
      false,
      false
    );
  }

  const configuration = getEmailConfiguration();
  let payload = notification.payload;
  let otpHash: string | undefined;
  if (
    notification.notificationType ===
    EmailNotificationType.PARENT_REGISTRATION_OTP
  ) {
    const otp = decryptParentOtpPayload(notification.payload);
    const expiresAt = new Date(otp.expiresAt);
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) {
      throw new EmailDeliveryError(
        "The parent verification code has expired.",
        false,
        false
      );
    }
    otpHash = otp.otpHash;
    payload = {
      code: otp.code,
      expiryMinutes: String(
        Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 60_000))
      ),
    };
  }

  const email = renderEmailTemplate(
    notification.templateId as EmailTemplateId,
    payload,
    configuration
  );
  const messageId = await sendTransactionalEmail(
    {
      email: notification.recipientEmail,
      name: notification.recipientName,
    },
    email
  );

  return {
    messageId,
    ...(otpHash ? { otpHash } : {}),
  };
}
