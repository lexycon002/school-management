import { EmailNotificationType, Prisma } from "@prisma/client";

export type EmailTemplateId =
  | "student-application-received"
  | "student-application-admin"
  | "student-application-approved"
  | "parent-student-application-approved"
  | "student-application-rejected"
  | "teacher-application-received"
  | "parent-registration-otp"
  | "parent-registration-approved"
  | "parent-registration-rejected"
  | "parent-student-linked";

export type EnqueueEmailInput = {
  recipientEmail: string;
  recipientName?: string | null;
  notificationType: EmailNotificationType;
  subject: string;
  templateId: EmailTemplateId;
  payload: Prisma.InputJsonValue;
  idempotencyKey: string;
  relatedEntityId?: string | null;
};

export type EmailConfiguration = {
  apiKey: string;
  senderEmail: string;
  senderName: string;
  replyTo: string;
  schoolEmail: string;
  schoolName: string;
};

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly manualRetryable: boolean = retryable
  ) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}
