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
} from "@/lib/parentRegistrationSecurity";
import { studentRegistrationGradeLevels } from "@/lib/studentRegistrationGrades";
import { buildStudentApplicationReceivedEmails } from "@/lib/email/emailNotificationFactory";
import {
  enqueueEmailNotification,
  processEmailNotificationSafely,
} from "@/lib/email/emailQueueService";

const genericResponse = () =>
  NextResponse.json(
    {
      message: "If the details are eligible, the registration request has been received. Check the submitted email for confirmation.",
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
  try {
    const clientAddress = getClientAddress(request.headers);
    await enforceRateLimit(`student-register:ip:${clientAddress}`, 8, 60 * 60 * 1000);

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
    await enforceRateLimit(`student-register:email:${email}`, 3, 60 * 60 * 1000);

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

    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      const emailNotificationIds = await prisma.$transaction(async (transaction) => {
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

        const [sequence] = await transaction.$queryRaw<Array<{ value: bigint }>>`
          SELECT nextval('"StudentAdmissionNumber_seq"') AS value
        `;
        if (!sequence) {
          throw new Error("Admission number sequence returned no value");
        }

        const generatedAdmissionNumber =
          `STU-${new Date().getUTCFullYear()}-${sequence.value.toString().padStart(6, "0")}`;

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
                admissionNumber: generatedAdmissionNumber,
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
                admissionNumber: true,
                surname: true,
                otherName: true,
              },
            },
          },
        });
        if (!applicant.student) {
          throw new Error("Student application profile could not be created.");
        }
        const notifications = buildStudentApplicationReceivedEmails({
          userId: applicant.id,
          email: applicant.email ?? email,
          firstName: applicant.name ?? input.firstName,
          surname: applicant.student.surname,
          otherName: applicant.student.otherName,
          admissionNumber: applicant.student.admissionNumber,
          gradeLevel: grade.level,
        });
        const notificationIds = [];
        for (const notification of notifications) {
          notificationIds.push(
            await enqueueEmailNotification(transaction, notification)
          );
        }
        return notificationIds;
      });
      await Promise.all(
        emailNotificationIds.map(processEmailNotificationSafely)
      );
    } catch (error) {
      if (isDuplicateContactConstraint(error)) {
        return duplicateDetailsResponse();
      }
      throw error;
    }

    return genericResponse();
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

    console.error("Student registration request failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      {
        error:
          "Student registration is temporarily unavailable. Please try again later or contact the school office.",
      },
      { status: 503 }
    );
  }
}
