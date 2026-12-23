import {
  EmailNotificationStatus,
  EmailNotificationType,
  Prisma,
} from "@prisma/client";
import prisma from "@/lib/prisma";

const pageSize = 20;

function getSafePayloadDetails(
  notificationType: EmailNotificationType,
  payload: Prisma.JsonValue
): Array<{ label: string; value: string }> {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return [];
  }

  if (notificationType === EmailNotificationType.PARENT_REGISTRATION_OTP) {
    return [{ label: "Payload", value: "Encrypted verification data is not displayed." }];
  }

  const keysByType: Partial<
    Record<EmailNotificationType, Array<[string, string]>>
  > = {
    [EmailNotificationType.STUDENT_APPLICATION_RECEIVED]: [
      ["Applicant", "studentName"],
      ["Application reference", "applicationReference"],
    ],
    [EmailNotificationType.STUDENT_APPLICATION_ADMIN]: [
      ["Applicant", "studentName"],
      ["Application reference", "applicationReference"],
      ["Grade level", "gradeLevel"],
    ],
    [EmailNotificationType.STUDENT_APPLICATION_APPROVED]: [
      ["Student", "studentName"],
      ["Application reference", "applicationReference"],
      ["Grade", "gradeLevel"],
      ["Class arm", "classArm"],
    ],
    [EmailNotificationType.STUDENT_APPLICATION_REJECTED]: [
      ["Student", "studentName"],
    ],
    [EmailNotificationType.TEACHER_APPLICATION_RECEIVED]: [
      ["Applicant", "applicantName"],
    ],
    [EmailNotificationType.PARENT_REGISTRATION_APPROVED]: [
      ["Parent", "parentName"],
    ],
    [EmailNotificationType.PARENT_REGISTRATION_REJECTED]: [
      ["Parent", "parentName"],
    ],
    [EmailNotificationType.PARENT_STUDENT_LINKED]: [
      ["Parent", "parentName"],
      ["Student", "studentName"],
    ],
  };
  return (keysByType[notificationType] ?? []).flatMap(([label, key]) => {
    const value = payload[key];
    return typeof value === "string" ? [{ label, value }] : [];
  });
}

export type EmailNotificationFilters = {
  page: number;
  recipient: string;
  status: string;
  type: string;
  from: string;
  to: string;
};

function validDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? date
    : null;
}

function validEnumValue<T extends string>(
  value: string,
  values: readonly T[]
): value is T {
  return values.some((candidate) => candidate === value);
}

export function parseEmailNotificationFilters(
  input: Partial<Record<keyof EmailNotificationFilters, string | undefined>>
): EmailNotificationFilters {
  const statuses = Object.values(EmailNotificationStatus);
  const types = Object.values(EmailNotificationType);
  const requestedPage = Number(input.page);
  const from = input.from ?? "";
  const to = input.to ?? "";

  return {
    page:
      Number.isInteger(requestedPage) && requestedPage > 0
        ? Math.min(requestedPage, 100_000)
        : 1,
    recipient: (input.recipient ?? "").trim().slice(0, 160),
    status:
      input.status && validEnumValue(input.status, statuses)
        ? input.status
        : "",
    type:
      input.type && validEnumValue(input.type, types) ? input.type : "",
    from: validDate(from) ? from : "",
    to: validDate(to) ? to : "",
  };
}

export async function getEmailNotificationManagementData(
  filters: EmailNotificationFilters
) {
  const conditions: Prisma.EmailNotificationWhereInput[] = [];
  if (filters.recipient) {
    conditions.push({
      recipientEmail: { contains: filters.recipient, mode: "insensitive" },
    });
  }
  if (filters.status) {
    conditions.push({
      status: filters.status as EmailNotificationStatus,
    });
  }
  if (filters.type) {
    conditions.push({
      notificationType: filters.type as EmailNotificationType,
    });
  }

  const dateFrom = validDate(filters.from);
  const dateTo = validDate(filters.to);
  if (dateFrom || dateTo) {
    conditions.push({
      createdAt: {
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo
          ? { lt: new Date(dateTo.getTime() + 24 * 60 * 60 * 1000) }
          : {}),
      },
    });
  }

  const where: Prisma.EmailNotificationWhereInput =
    conditions.length > 0 ? { AND: conditions } : {};
  const [total, groups] = await Promise.all([
    prisma.emailNotification.count({ where }),
    prisma.emailNotification.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ]);
  const totalPages = Math.ceil(total / pageSize);
  const page = Math.min(filters.page, Math.max(1, totalPages));
  const pageRows = await prisma.emailNotification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        recipientEmail: true,
        recipientName: true,
        notificationType: true,
        subject: true,
        templateId: true,
        status: true,
        providerMessageId: true,
        attemptCount: true,
        lastError: true,
        nextRetryAt: true,
        acceptedAt: true,
        lastAttemptedAt: true,
        createdAt: true,
        isRetryable: true,
        payload: true,
      },
    });
  const counts: Record<EmailNotificationStatus, number> = {
    [EmailNotificationStatus.PENDING]: 0,
    [EmailNotificationStatus.PROCESSING]: 0,
    [EmailNotificationStatus.ACCEPTED]: 0,
    [EmailNotificationStatus.FAILED]: 0,
    [EmailNotificationStatus.CANCELLED]: 0,
  };
  for (const group of groups) {
    counts[group.status] = group._count._all;
  }

  return {
    rows: pageRows.map(({ payload, ...notification }) => ({
      ...notification,
      details: getSafePayloadDetails(
        notification.notificationType,
        payload
      ),
    })),
    page,
    pageSize,
    total,
    totalPages,
    counts,
  };
}
