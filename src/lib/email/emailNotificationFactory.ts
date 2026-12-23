import { EmailNotificationType } from "@prisma/client";
import { getSchoolGradeLabel } from "@/lib/studentRegistrationGrades";
import type { EnqueueEmailInput } from "./emailTypes";
import { encryptParentOtpPayload } from "./emailPayloadCrypto";

const schoolName = "Federal Government College, Ijanikin";

function studentName(firstName: string | null, surname: string, otherName?: string | null) {
  return [firstName, otherName, surname]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

function adminReviewUrl(): string {
  const configuredUrl = process.env.NEXTAUTH_URL?.trim();
  if (!configuredUrl) {
    return "";
  }

  try {
    const base = new URL(configuredUrl);
    if (base.protocol !== "https:" && base.protocol !== "http:") {
      return "";
    }
    return new URL("/dashboard/admin/student-applications", base).toString();
  } catch {
    return "";
  }
}

export function buildStudentApplicationReceivedEmails(input: {
  userId: string;
  email: string;
  firstName: string;
  surname: string;
  otherName?: string | null;
  applicationReference: string;
  gradeLevel: number;
}): EnqueueEmailInput[] {
  const name = studentName(input.firstName, input.surname, input.otherName);
  const gradeLabel = getSchoolGradeLabel(input.gradeLevel);
  if (!gradeLabel) {
    throw new Error("Cannot notify about an unsupported student grade.");
  }

  const notifications: EnqueueEmailInput[] = [
    {
      recipientEmail: input.email,
      recipientName: name,
      notificationType: EmailNotificationType.STUDENT_APPLICATION_RECEIVED,
      subject:
        "Student Application Received – Federal Government College, Ijanikin",
      templateId: "student-application-received",
      payload: {
        studentName: name,
        applicationReference: input.applicationReference,
      },
      idempotencyKey: `student-application-received:${input.userId}`,
      relatedEntityId: input.userId,
    },
  ];
  const schoolEmail = process.env.SCHOOL_EMAIL?.trim();
  if (!schoolEmail) {
    console.error("Admin application notification was not queued: SCHOOL_EMAIL is missing.");
    return notifications;
  }

  notifications.push({
      recipientEmail: schoolEmail,
      recipientName: null,
      notificationType: EmailNotificationType.STUDENT_APPLICATION_ADMIN,
      subject: `New Student Application – ${schoolName}`,
      templateId: "student-application-admin",
      payload: {
        studentName: name,
        applicationReference: input.applicationReference,
        gradeLevel: gradeLabel,
        reviewUrl: adminReviewUrl(),
      },
      idempotencyKey: `student-application-admin:${input.userId}`,
      relatedEntityId: input.userId,
    });
  return notifications;
}

export function buildStudentDecisionEmail(input: {
  userId: string;
  email: string | null;
  firstName: string | null;
  surname: string;
  otherName?: string | null;
  decision: "APPROVED" | "REJECTED";
  applicationReference?: string;
  admissionNumber?: string;
  gradeLevel?: number;
  classArm?: string | null;
}): EnqueueEmailInput | null {
  if (!input.email) {
    return null;
  }

  const name = studentName(input.firstName, input.surname, input.otherName);
  if (input.decision === "APPROVED") {
    const gradeLabel =
      input.gradeLevel === undefined
        ? undefined
        : getSchoolGradeLabel(input.gradeLevel);
    if (!gradeLabel || !input.classArm || !input.admissionNumber?.trim()) {
      throw new Error(
        "Approved student notifications require an admission number, assigned grade, and class arm."
      );
    }
    return {
      recipientEmail: input.email,
      recipientName: name,
      notificationType: EmailNotificationType.STUDENT_APPLICATION_APPROVED,
      subject: `Student Application Approved – ${schoolName}`,
      templateId: "student-application-approved",
      payload: {
        studentName: name,
        ...(input.applicationReference
          ? { applicationReference: input.applicationReference }
          : {}),
        admissionNumber: input.admissionNumber,
        gradeLevel: gradeLabel,
        classArm: input.classArm,
      },
      idempotencyKey: `student-application-approved:${input.userId}`,
      relatedEntityId: input.userId,
    };
  }

  return {
    recipientEmail: input.email,
    recipientName: name,
    notificationType: EmailNotificationType.STUDENT_APPLICATION_REJECTED,
    subject: `Student Application Update – ${schoolName}`,
    templateId: "student-application-rejected",
    payload: { studentName: name },
    idempotencyKey: `student-application-rejected:${input.userId}`,
    relatedEntityId: input.userId,
  };
}

export function buildParentStudentApprovalEmail(input: {
  studentUserId: string;
  parentId: string;
  email: string;
  parentName: string;
  studentName: string;
  applicationReference?: string;
  admissionNumber: string;
  gradeLevel: number;
  classArm: string;
}): EnqueueEmailInput {
  const gradeLabel = getSchoolGradeLabel(input.gradeLevel);
  if (!gradeLabel || !input.classArm.trim() || !input.admissionNumber.trim()) {
    throw new Error(
      "Approved parent notifications require an admission number, assigned grade, and class arm."
    );
  }

  return {
    recipientEmail: input.email,
    recipientName: input.parentName,
    notificationType: EmailNotificationType.STUDENT_APPLICATION_APPROVED,
    subject: `Student Admission Approved – ${schoolName}`,
    templateId: "parent-student-application-approved",
    payload: {
      parentName: input.parentName,
      studentName: input.studentName,
      ...(input.applicationReference
        ? { applicationReference: input.applicationReference }
        : {}),
      admissionNumber: input.admissionNumber,
      gradeLevel: gradeLabel,
      classArm: input.classArm,
    },
    idempotencyKey: `student-application-approved-parent:${input.studentUserId}:${input.parentId}`,
    relatedEntityId: input.studentUserId,
  };
}

export function buildTeacherApplicationReceivedEmail(input: {
  userId: string;
  email: string;
  applicantName: string;
}): EnqueueEmailInput {
  return {
    recipientEmail: input.email,
    recipientName: input.applicantName,
    notificationType: EmailNotificationType.TEACHER_APPLICATION_RECEIVED,
    subject: `Teacher Application Received – ${schoolName}`,
    templateId: "teacher-application-received",
    payload: { applicantName: input.applicantName },
    idempotencyKey: `teacher-application-received:${input.userId}`,
    relatedEntityId: input.userId,
  };
}

export function buildParentOtpEmail(input: {
  requestId: string;
  email: string;
  name: string;
  code: string;
  otpHash: string;
  expiresAt: Date;
}): EnqueueEmailInput {
  return {
    recipientEmail: input.email,
    recipientName: input.name,
    notificationType: EmailNotificationType.PARENT_REGISTRATION_OTP,
    subject: `Parent Registration Verification – ${schoolName}`,
    templateId: "parent-registration-otp",
    payload: encryptParentOtpPayload({
      code: input.code,
      otpHash: input.otpHash,
      expiresAt: input.expiresAt.toISOString(),
    }),
    idempotencyKey: `parent-registration-otp:${input.requestId}:${input.otpHash}`,
    relatedEntityId: input.requestId,
  };
}

export function buildParentRegistrationDecisionEmail(input: {
  requestId: string;
  email: string;
  parentName: string;
  decision: "APPROVED" | "REJECTED";
}): EnqueueEmailInput {
  const approved = input.decision === "APPROVED";
  return {
    recipientEmail: input.email,
    recipientName: input.parentName,
    notificationType: approved
      ? EmailNotificationType.PARENT_REGISTRATION_APPROVED
      : EmailNotificationType.PARENT_REGISTRATION_REJECTED,
    subject: `${approved ? "Parent Registration Approved" : "Parent Registration Update"} – ${schoolName}`,
    templateId: approved
      ? "parent-registration-approved"
      : "parent-registration-rejected",
    payload: { parentName: input.parentName },
    idempotencyKey: `parent-registration-${input.decision.toLowerCase()}:${input.requestId}`,
    relatedEntityId: input.requestId,
  };
}

export function buildParentStudentLinkedEmail(input: {
  studentId: string;
  parentId: string;
  email: string;
  parentName: string;
  studentName: string;
}): EnqueueEmailInput {
  return {
    recipientEmail: input.email,
    recipientName: input.parentName,
    notificationType: EmailNotificationType.PARENT_STUDENT_LINKED,
    subject: `Student Linked to Parent Account – ${schoolName}`,
    templateId: "parent-student-linked",
    payload: {
      parentName: input.parentName,
      studentName: input.studentName,
    },
    idempotencyKey: `parent-student-linked:${input.studentId}:${input.parentId}`,
    relatedEntityId: input.studentId,
  };
}
