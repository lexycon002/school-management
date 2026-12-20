import { afterEach, describe, expect, it, vi } from "vitest";
import {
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
      admissionNumber: "STU-2026-000001",
      gradeLevel: 1,
    });

    expect(notifications).toHaveLength(2);
    expect(notifications[0]).toMatchObject({
      recipientEmail: "student@example.test",
      subject:
        "Student Application Received – Federal Government College, Ijanikin",
      idempotencyKey: "student-application-received:student-user-1",
    });
    expect(notifications[1]).toMatchObject({
      recipientEmail: "admissions@example.test",
      notificationType: "STUDENT_APPLICATION_ADMIN",
      idempotencyKey: "student-application-admin:student-user-1",
      payload: {
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000001",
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
