import { describe, expect, it } from "vitest";
import { renderEmailTemplate } from "./emailTemplates";

const configuration = {
  schoolName: "Federal Government College, Ijanikin",
  schoolEmail: "school@example.test",
};

describe("transactional email templates", () => {
  it("confirms a student application without implying admission and escapes names", () => {
    const email = renderEmailTemplate(
      "student-application-received",
      {
        studentName: "<img src=x onerror=alert(1)>",
        applicationReference: "STU-2026-000001",
      },
      configuration
    );

    expect(email.subject).toBe(
      "Student Application Received – Federal Government College, Ijanikin"
    );
    expect(email.htmlContent).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(email.htmlContent).not.toContain("<img src=x");
    expect(email.textContent).toContain("pending school review");
    expect(email.textContent).toContain("does not indicate admission");
    expect(email.textContent).toContain("STU-2026-000001");
  });

  it("includes the required applicant reference, grade, and Admin link", () => {
    const email = renderEmailTemplate(
      "student-application-admin",
      {
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000001",
        admissionNumber: "FGCI/2026/0001",
        gradeLevel: "JSS1",
        reviewUrl: "https://school.example.test/dashboard/admin/student-applications",
      },
      configuration
    );

    expect(email.htmlContent).toContain("Amina Applicant");
    expect(email.htmlContent).toContain("STU-2026-000001");
    expect(email.htmlContent).toContain("JSS1");
    expect(email.htmlContent).toContain(
      "https://school.example.test/dashboard/admin/student-applications"
    );
  });

  it("includes the verified assignment in approval mail", () => {
    const email = renderEmailTemplate(
      "student-application-approved",
      {
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000001",
        admissionNumber: "FGCI/2026/0001",
        gradeLevel: "JSS1",
        classArm: "JSS1A",
      },
      configuration
    );

    expect(email.textContent).toContain("approved");
    expect(email.textContent).toContain("STU-2026-000001");
    expect(email.textContent).toContain("FGCI/2026/0001");
    expect(email.textContent).toContain("JSS1");
    expect(email.textContent).toContain("JSS1A");
    expect(email.textContent).toContain(configuration.schoolEmail);
  });

  it("notifies the linked parent with the student reference and verified assignment", () => {
    const email = renderEmailTemplate(
      "parent-student-application-approved",
      {
        parentName: "Fatima Guardian",
        studentName: "Amina Applicant",
        applicationReference: "STU-2026-000001",
        admissionNumber: "FGCI/2026/0001",
        gradeLevel: "JSS1",
        classArm: "JSS1A",
      },
      configuration
    );

    expect(email.textContent).toContain("Dear Fatima Guardian");
    expect(email.textContent).toContain("Amina Applicant");
    expect(email.textContent).toContain("STU-2026-000001");
    expect(email.textContent).toContain("FGCI/2026/0001");
    expect(email.textContent).toContain("JSS1");
    expect(email.textContent).toContain("JSS1A");
    expect(email.textContent).toContain("next steps");
  });

  it("does not expose internal review notes in rejection messages", () => {
    const email = renderEmailTemplate(
      "student-application-rejected",
      { studentName: "Amina Applicant", reviewNote: "private reviewer note" },
      configuration
    );

    expect(email.textContent).toContain("unable to approve");
    expect(email.textContent).not.toContain("private reviewer note");
    expect(email.htmlContent).not.toContain("private reviewer note");
  });
});
