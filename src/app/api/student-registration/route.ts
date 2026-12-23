import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { StudentRegistrationSchema } from "@/lib/applicationSchemas";
import {
  enforceRateLimit,
  getClientAddress,
  normalizeEmail,
  normalizePhone,
  RateLimitExceededError,
  type RateLimitOperationStage,
} from "@/lib/parentRegistrationSecurity";
import { studentRegistrationGradeLevels } from "@/lib/studentRegistrationGrades";
import { buildStudentApplicationReceivedEmails } from "@/lib/email/emailNotificationFactory";
import {
  enqueueEmailNotification,
  processEmailNotificationSafely,
} from "@/lib/email/emailQueueService";

type RegistrationStage =
  | "IP_RATE_LIMIT"
  | "EMAIL_RATE_LIMIT"
  | "VALIDATION"
  | "DUPLICATE_CHECK"
  | "PASSWORD_HASH"
  | "GRADE_LOOKUP"
  | "APPLICATION_REFERENCE"
  | "USER_STUDENT_CREATE"
  | "EMAIL_OUTBOX_CREATE"
  | "EMAIL_OUTBOX_CREATE_MANY"
  | "EMAIL_OUTBOX_FIND_UNIQUE"
  | "TRANSACTION_COMMIT";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getSafeErrorClass(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError";
  const name = error.constructor.name;
  return /^[A-Za-z][A-Za-z0-9]*$/.test(name) ? name : "UnknownError";
}

function getPrismaErrorCode(error: unknown): string | undefined {
  if (!isRecord(error)) return undefined;
  return typeof error.code === "string" && /^P\d{4}$/.test(error.code)
    ? error.code
    : undefined;
}

function safeDiagnosticIdentifier(value: unknown): string | undefined {
  return typeof value === "string" &&
    /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(value)
    ? value
    : undefined;
}

function getSafePrismaMeta(error: unknown) {
  if (!isRecord(error) || !isRecord(error.meta)) return undefined;

  const meta = error.meta;
  const safeMeta: {
    modelName?: string;
    field_name?: string;
    constraint?: string;
    target?: string | string[];
  } = {};

  for (const field of ["modelName", "field_name", "constraint"] as const) {
    const value = safeDiagnosticIdentifier(meta[field]);
    if (value) safeMeta[field] = value;
  }

  if (typeof meta.target === "string") {
    safeMeta.target = safeDiagnosticIdentifier(meta.target);
  } else if (Array.isArray(meta.target)) {
    const targets = meta.target
      .map(safeDiagnosticIdentifier)
      .filter((value): value is string => Boolean(value));
    if (targets.length) safeMeta.target = targets;
  }

  return Object.keys(safeMeta).length ? safeMeta : undefined;
}

const safePrismaErrorDescriptions: Record<string, string> = {
  P1000: "Database authentication failed; raw error details suppressed",
  P1001: "Database server unreachable; raw error details suppressed",
  P1002: "Database connection timed out; raw error details suppressed",
  P1008: "Database operation timed out; raw error details suppressed",
  P1017: "Database connection closed; raw error details suppressed",
  P2002: "Unique constraint violation; raw error details suppressed",
  P2003: "Foreign key constraint violation; raw error details suppressed",
  P2010: "Raw database query failed; query details suppressed",
  P2021: "Database table not found; raw error details suppressed",
  P2022: "Database column not found; raw error details suppressed",
  P2024: "Database connection pool timed out; raw error details suppressed",
  P2025: "Required record not found; raw error details suppressed",
  P2028: "Database transaction failed; raw error details suppressed",
  P2034: "Database transaction conflict; raw error details suppressed",
};

function getSafeErrorDescription(error: unknown): string {
  try {
    const code = getPrismaErrorCode(error);
    if (code === "P2028") {
      const message =
        error instanceof Error && typeof error.message === "string"
          ? error.message.toLowerCase()
          : "";
      if (/\b(maxwait|acquir|start a transaction)\b/.test(message)) {
        return "P2028 transaction acquisition or wait failure";
      }
      if (/\b(timeout|timed out|expired)\b/.test(message)) {
        return "P2028 transaction timeout or expiration";
      }
      if (/\b(closed|not found|already committed)\b/.test(message)) {
        return "P2028 transaction closed or unavailable";
      }
      return "P2028 transaction API error; cause unclassified";
    }

    if (code) {
      return (
        safePrismaErrorDescriptions[code] ??
        "Prisma request failed; raw error details suppressed"
      ).slice(0, 160);
    }

    return getSafeErrorClass(error).startsWith("Prisma")
      ? "Prisma request failed without a recognized code; raw error details suppressed"
      : "Registration failed; raw error details suppressed";
  } catch {
    return "Registration failure; raw error details suppressed";
  }
}

const genericResponse = (applicationReference: string) =>
  NextResponse.json(
    {
      message:
        "Your application was received. Keep this application tracking reference; it is not confirmation of admission.",
      applicationReference,
    },
    { status: 202 }
  );

const duplicateDetailsResponse = () =>
  NextResponse.json(
    {
      error:
        "An account or student application may already use those contact details. Sign in or use different contact details.",
    },
    { status: 409 }
  );

function invalidRegistrationMessage(issues: Array<{ path: PropertyKey[] }>) {
  const fieldLabels: Record<string, string> = {
    firstName: "first name",
    surname: "last name",
    otherName: "other name",
    email: "email",
    phone: "phone number",
    birthday: "date of birth",
    sex: "gender",
    address: "address",
    gradeId: "grade level",
    password: "password",
    confirmPassword: "password confirmation",
  };
  const invalidFields = [
    ...new Set(
      issues
        .map((issue) => fieldLabels[String(issue.path[0])])
        .filter((label): label is string => Boolean(label))
    ),
  ];

  return invalidFields.length > 0
    ? `Please check these registration details: ${invalidFields.join(", ")}.`
    : "Check the registration details and password confirmation.";
}

function isDuplicateContactConstraint(error: unknown): boolean {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    error.code !== "P2002" ||
    !("meta" in error) ||
    typeof error.meta !== "object" ||
    error.meta === null ||
    !("target" in error.meta)
  ) {
    return false;
  }

  const targets = Array.isArray(error.meta.target)
    ? error.meta.target
    : [error.meta.target];
  return targets.some(
    (target) =>
      typeof target === "string" &&
      /email|username|phone/i.test(target)
  );
}

export async function POST(request: NextRequest) {
  let stage: RegistrationStage = "IP_RATE_LIMIT";
  let rateLimitOperationStage: RateLimitOperationStage | undefined;
  try {
    const clientAddress = getClientAddress(request.headers);
    rateLimitOperationStage = undefined;
    await enforceRateLimit(
      `student-register:ip:${clientAddress}`,
      8,
      60 * 60 * 1000,
      (operationStage) => {
        rateLimitOperationStage = operationStage;
      }
    );

    stage = "VALIDATION";
    const text = await request.text();
    if (text.length > 16_384) {
      return NextResponse.json({ error: "Registration details are too large." }, { status: 413 });
    }

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Check the registration details." }, { status: 400 });
    }

    const parsed = StudentRegistrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: invalidRegistrationMessage(parsed.error.issues) },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const email = normalizeEmail(input.email);
    const phone = normalizePhone(input.phone);
    stage = "EMAIL_RATE_LIMIT";
    rateLimitOperationStage = undefined;
    await enforceRateLimit(
      `student-register:email:${email}`,
      3,
      60 * 60 * 1000,
      (operationStage) => {
        rateLimitOperationStage = operationStage;
      }
    );

    stage = "DUPLICATE_CHECK";
    const duplicateEmail = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    });
    const duplicatePhone = await prisma.student.findFirst({
      where: { phone },
      select: { id: true },
    });
    if (duplicateEmail || duplicatePhone) {
      return duplicateDetailsResponse();
    }

    stage = "PASSWORD_HASH";
    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      stage = "GRADE_LOOKUP";
      const registration = await prisma.$transaction(async (transaction) => {
        stage = "GRADE_LOOKUP";
        const grade = await transaction.grade.findUnique({
          where: { id: input.gradeId },
          select: { id: true, level: true, isActive: true },
        });
        if (
          !grade ||
          !grade.isActive ||
          !studentRegistrationGradeLevels.some((level) => level === grade.level)
        ) {
          throw new Error("Requested grade is unavailable");
        }

        stage = "APPLICATION_REFERENCE";
        const [sequence] = await transaction.$queryRaw<Array<{ value: bigint }>>`
          SELECT nextval('"StudentApplicationReference_seq"') AS value
        `;
        if (!sequence) {
          throw new Error("Application reference sequence returned no value");
        }

        const applicationReference =
          `STU-${new Date().getUTCFullYear()}-${sequence.value.toString().padStart(6, "0")}`;

        stage = "USER_STUDENT_CREATE";
        const applicant = await transaction.user.create({
          data: {
            username: email,
            email,
            phone,
            password: passwordHash,
            name: input.firstName,
            role: UserRole.STUDENT,
            isActive: false,
            applicationStatus: "PENDING",
            student: {
              create: {
                applicationReference,
                surname: input.surname,
                otherName: input.otherName || null,
                phone,
                address: input.address,
                bloodType: null,
                sex: input.sex,
                birthday: input.birthday,
                gradeId: grade.id,
                classId: null,
              },
            },
          },
          select: {
            id: true,
            name: true,
            email: true,
            student: {
              select: {
                applicationReference: true,
                surname: true,
                otherName: true,
              },
            },
          },
        });
        const savedApplicationReference =
          applicant.student?.applicationReference;
        if (!applicant.student || !savedApplicationReference) {
          throw new Error("Student application reference could not be saved.");
        }
        stage = "EMAIL_OUTBOX_CREATE";
        const notifications = buildStudentApplicationReceivedEmails({
          userId: applicant.id,
          email: applicant.email ?? email,
          firstName: applicant.name ?? input.firstName,
          surname: applicant.student.surname,
          otherName: applicant.student.otherName,
          applicationReference: savedApplicationReference,
          gradeLevel: grade.level,
        });
        const notificationIds: string[] = [];
        for (const notification of notifications) {
          stage = "EMAIL_OUTBOX_CREATE";
          notificationIds.push(
            await enqueueEmailNotification(
              transaction,
              notification,
              (operationStage) => {
                stage = operationStage;
              }
            )
          );
        }
        stage = "TRANSACTION_COMMIT";
        return {
          applicationReference: savedApplicationReference,
          notificationIds,
        };
      });
      await Promise.all(
        registration.notificationIds.map(processEmailNotificationSafely)
      );
      return genericResponse(registration.applicationReference);
    } catch (error) {
      if (isDuplicateContactConstraint(error)) {
        return duplicateDetailsResponse();
      }
      throw error;
    }

  } catch (error) {
    if (error instanceof RateLimitExceededError) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        { status: 429 }
      );
    }

    if (error instanceof Error && error.message === "Requested grade is unavailable") {
      return NextResponse.json(
        { error: "Select an active grade level from the registration list." },
        { status: 400 }
      );
    }

    try {
      console.error("Student registration request failed", {
        stage,
        rateLimitOperationStage,
        errorClass: getSafeErrorClass(error),
        prismaCode: getPrismaErrorCode(error),
        prismaMeta: getSafePrismaMeta(error),
        description: getSafeErrorDescription(error),
      });
    } catch {
      // Diagnostic failures must not replace the existing registration response.
    }
    return NextResponse.json(
      {
        error:
          "Student registration is temporarily unavailable. Please try again later or contact the school office.",
      },
      { status: 503 }
    );
  }
}
