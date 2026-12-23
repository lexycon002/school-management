import { getEmailConfiguration } from "./emailConfiguration";
import { EmailDeliveryError } from "./emailTypes";
import type { RenderedEmail } from "./emailTemplates";

export type BrevoRecipient = {
  email: string;
  name?: string | null;
};

const preSubmissionNetworkErrorCodes = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "UND_ERR_CONNECT_TIMEOUT",
]);

function isKnownPreSubmissionFailure(error: unknown): boolean {
  if (
    typeof error !== "object" ||
    error === null ||
    !("cause" in error) ||
    typeof error.cause !== "object" ||
    error.cause === null ||
    !("code" in error.cause) ||
    typeof error.cause.code !== "string"
  ) {
    return false;
  }

  return preSubmissionNetworkErrorCodes.has(error.cause.code);
}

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
    } catch (error) {
      if (isKnownPreSubmissionFailure(error)) {
        throw new EmailDeliveryError(
          "The connection to Brevo failed before the request was submitted.",
          true,
          true
        );
      }

      throw new EmailDeliveryError(
        "The Brevo request outcome is unknown after a network error. Manual review is required before retrying.",
        false,
        true
      );
    }

    if (!response.ok) {
      if (response.status === 425 || response.status === 429) {
        throw new EmailDeliveryError(
          `Brevo rejected the email request (HTTP ${response.status}).`,
          true,
          true
        );
      }

      if (response.status === 408 || response.status >= 500) {
        throw new EmailDeliveryError(
          `Brevo returned HTTP ${response.status}; provider acceptance is unknown. Manual review is required before retrying.`,
          false,
          true
        );
      }

      throw new EmailDeliveryError(
        `Brevo rejected the email request (HTTP ${response.status}).`,
        false,
        response.status === 401 || response.status === 403
      );
    }

    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch {
      throw new EmailDeliveryError(
        "Brevo accepted the request without a readable message ID; delivery status is unconfirmed.",
        false,
        true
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
        true
      );
    }

    return responseBody.messageId;
  } finally {
    clearTimeout(timeout);
  }
}
