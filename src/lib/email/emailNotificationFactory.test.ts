import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildParentStudentApprovalEmail,
  buildParentRegistrationDecisionEmail,
  buildStudentApplicationReceivedEmails,
  buildStudentDecisionEmail,
} from "./emailNotificationFactory";

describe("notification creation for application workflows", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates idempotent student and Admin notifications with only required application data", () => {
    vi.stubEnv("SCHOOL_EMAIL", "admissions@example.test");
    vi.stubEnv("NEXTAUTH_URL", "https://school.example.test");

    const notifications = buildStudentApplicationReceivedEmails({
      userId: "student-user-1",
      email: "student@example.test",
      firstName: "Amina",
      surname: "Applicant",
      applicationReference: "STU-2026-000031",
      gradeLevel: 1,
    });

    expect(notifications).toHaveLength(2);
    expect(notifications[0]).toMatchObject({
      recipientEmail: "student@example.test",
      subject:
        "Student Application Received – Federal Government College, Ijanikin",
      idempotencyKey: "student-application-received:student-user-1",
      payload: {
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000031",
      },
    });
    expect(notifications[1]).toMatchObject({
      recipientEmail: "admissions@example.test",
      notificationType: "STUDENT_APPLICATION_ADMIN",
      idempotencyKey: "student-application-admin:student-user-1",
      payload: {
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000031",
        gradeLevel: "JSS1",
        reviewUrl:
          "https://school.example.test/dashboard/admin/student-applications",
      },
    });
  });

  it("builds approval data from the assigned class and never includes rejection notes", () => {
    const approved = buildStudentDecisionEmail({
      userId: "student-user-1",
      email: "student@example.test",
      firstName: "Amina",
      surname: "Applicant",
      decision: "APPROVED",
      applicationReference: "STU-2026-000001",
      admissionNumber: "FGCI/2026/0001",
      gradeLevel: 1,
      classArm: "JSS1A",
    });
    const rejected = buildStudentDecisionEmail({
      userId: "student-user-2",
      email: "student@example.test",
      firstName: "Amina",
      surname: "Applicant",
      decision: "REJECTED",
    });

    expect(approved).toMatchObject({
      notificationType: "STUDENT_APPLICATION_APPROVED",
      payload: {
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000001",
        admissionNumber: "FGCI/2026/0001",
        gradeLevel: "JSS1",
        classArm: "JSS1A",
      },
    });
    expect(rejected).toMatchObject({
      notificationType: "STUDENT_APPLICATION_REJECTED",
      payload: { studentName: "Amina Applicant" },
    });
    expect(rejected?.payload).not.toHaveProperty("reviewNote");
  });

  it("builds a separate, idempotent approval notification for the linked parent", () => {
    const notification = buildParentStudentApprovalEmail({
      studentUserId: "student-user-1",
      parentId: "parent-1",
      email: "guardian@example.test",
      parentName: "Fatima Guardian",
      studentName: "Amina Applicant",
      applicationReference: "STU-2026-000001",
      admissionNumber: "FGCI/2026/0001",
      gradeLevel: 3,
      classArm: "JSS3A",
    });

    expect(notification).toMatchObject({
      recipientEmail: "guardian@example.test",
      notificationType: "STUDENT_APPLICATION_APPROVED",
      templateId: "parent-student-application-approved",
      idempotencyKey: "student-application-approved-parent:student-user-1:parent-1",
      payload: {
        parentName: "Fatima Guardian",
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000001",
        admissionNumber: "FGCI/2026/0001",
        gradeLevel: "JSS3",
        classArm: "JSS3A",
      },
    });
  });

  it("uses distinct idempotency keys for parent registration decisions", () => {
    const approved = buildParentRegistrationDecisionEmail({
      requestId: "parent-request-1",
      email: "parent@example.test",
      parentName: "Parent Name",
      decision: "APPROVED",
    });
    const rejected = buildParentRegistrationDecisionEmail({
      requestId: "parent-request-1",
      email: "parent@example.test",
      parentName: "Parent Name",
      decision: "REJECTED",
    });

    expect(approved.idempotencyKey).not.toBe(rejected.idempotencyKey);
    expect(rejected.payload).not.toHaveProperty("reviewNote");
  });
});
