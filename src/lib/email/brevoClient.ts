import { getEmailConfiguration } from "./emailConfiguration";
import { EmailDeliveryError } from "./emailTypes";
import type { RenderedEmail } from "./emailTemplates";

export type BrevoRecipient = {
  email: string;
  name?: string | null;
};

export async function sendTransactionalEmail(
  recipient: BrevoRecipient,
  email: RenderedEmail
): Promise<string> {
  const configuration = getEmailConfiguration();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    let response: Response;
    try {
      response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          accept: "application/json",
          "api-key": configuration.apiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sender: {
            email: configuration.senderEmail,
            name: configuration.senderName,
          },
          to: [{ email: recipient.email, ...(recipient.name ? { name: recipient.name } : {}) }],
          replyTo: { email: configuration.replyTo },
          subject: email.subject,
          htmlContent: email.htmlContent,
          textContent: email.textContent,
        }),
        signal: controller.signal,
      });
    } catch {
      throw new EmailDeliveryError(
        "Brevo could not be reached.",
        true,
        true
      );
    }

    if (!response.ok) {
      const retryable =
        response.status === 408 ||
        response.status === 425 ||
        response.status === 429 ||
        response.status >= 500;
      const manualRetryable =
        retryable || response.status === 401 || response.status === 403;
      throw new EmailDeliveryError(
        `Brevo rejected the email request (HTTP ${response.status}).`,
        retryable,
        manualRetryable
      );
    }

    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch {
      throw new EmailDeliveryError(
        "Brevo accepted the request without a readable message ID; delivery status is unconfirmed.",
        false,
        false
      );
    }

    if (
      typeof responseBody !== "object" ||
      responseBody === null ||
      !("messageId" in responseBody) ||
      typeof responseBody.messageId !== "string" ||
      responseBody.messageId.length === 0
    ) {
      throw new EmailDeliveryError(
        "Brevo accepted the request without a message ID; delivery status is unconfirmed.",
        false,
        false
      );
    }

    return responseBody.messageId;
  } finally {
    clearTimeout(timeout);
  }
}
