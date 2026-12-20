import type { EmailConfiguration } from "./emailTypes";
import { EmailDeliveryError } from "./emailTypes";

const emailAddressPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getEmailConfiguration(): EmailConfiguration {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.EMAIL_FROM?.trim();
  const senderName = process.env.EMAIL_FROM_NAME?.trim();
  const replyTo = process.env.EMAIL_REPLY_TO?.trim();
  const schoolEmail = process.env.SCHOOL_EMAIL?.trim();
  const schoolName = process.env.SCHOOL_NAME?.trim();

  if (!apiKey) {
    throw new EmailDeliveryError(
      "Brevo API key is not configured.",
      false,
      true
    );
  }
  if (!senderEmail || !emailAddressPattern.test(senderEmail)) {
    throw new EmailDeliveryError(
      "The configured sender email address is invalid.",
      false,
      true
    );
  }
  if (!senderName) {
    throw new EmailDeliveryError(
      "The configured sender name is missing.",
      false,
      true
    );
  }
  if (!replyTo || !emailAddressPattern.test(replyTo)) {
    throw new EmailDeliveryError(
      "The configured reply-to email address is invalid.",
      false,
      true
    );
  }
  if (!schoolEmail || !emailAddressPattern.test(schoolEmail)) {
    throw new EmailDeliveryError(
      "The configured school email address is invalid.",
      false,
      true
    );
  }
  if (!schoolName) {
    throw new EmailDeliveryError(
      "The configured school name is missing.",
      false,
      true
    );
  }

  return {
    apiKey,
    senderEmail,
    senderName,
    replyTo,
    schoolEmail,
    schoolName,
  };
}

export function isEmailAddress(value: string): boolean {
  return emailAddressPattern.test(value);
}
