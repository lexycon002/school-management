import { EmailDeliveryError } from "./emailTypes";
import type { EmailConfiguration, EmailTemplateId } from "./emailTypes";
import type { Prisma } from "@prisma/client";

export type RenderedEmail = {
  subject: string;
  htmlContent: string;
  textContent: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function objectPayload(payload: Prisma.JsonValue): Prisma.JsonObject {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    throw new EmailDeliveryError(
      "The queued email template data is invalid.",
      false,
      false
    );
  }
  return payload;
}

function requiredString(
  payload: Prisma.JsonObject,
  key: string
): string {
  const value = payload[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new EmailDeliveryError(
      "The queued email template data is incomplete.",
      false,
      false
    );
  }
  return value;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 16px;line-height:1.6;color:#334155;">${text}</p>`;
}

function renderLayout(
  title: string,
  content: string,
  configuration: Pick<EmailConfiguration, "schoolName" | "schoolEmail">
): string {
  const schoolName = escapeHtml(configuration.schoolName);
  const schoolEmail = escapeHtml(configuration.schoolEmail);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;padding:24px 12px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
          <tr><td style="background:#0b1b31;padding:24px 28px;color:#ffffff;">
            <p style="margin:0 0 6px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#bae6fd;">${schoolName}</p>
            <h1 style="margin:0;font-size:22px;line-height:1.3;">${escapeHtml(title)}</h1>
          </td></tr>
          <tr><td style="padding:28px;">${content}</td></tr>
          <tr><td style="padding:18px 28px;border-top:1px solid #e2e8f0;color:#64748b;font-size:12px;line-height:1.5;">
            <p style="margin:0;">${schoolName}</p>
            <p style="margin:4px 0 0;">For assistance, contact <a style="color:#0369a1;" href="mailto:${schoolEmail}">${schoolEmail}</a>.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function renderEmailTemplate(
  templateId: EmailTemplateId,
  payload: Prisma.JsonValue,
  configuration: Pick<EmailConfiguration, "schoolName" | "schoolEmail">
): RenderedEmail {
  const values = objectPayload(payload);
  const schoolName = configuration.schoolName;
  const schoolEmail = configuration.schoolEmail;

  switch (templateId) {
    case "student-application-received": {
      const studentName = requiredString(values, "studentName");
      const applicationReference =
        typeof values.applicationReference === "string" &&
        values.applicationReference.trim()
          ? values.applicationReference
          : null;
      const subject =
        "Student Application Received – Federal Government College, Ijanikin";
      const content =
        paragraph(`Dear ${escapeHtml(studentName)},`) +
        paragraph(`Thank you for applying to ${escapeHtml(schoolName)}. We confirm that your application has been received and is pending school review.`) +
        (applicationReference
          ? `<p style="margin:0 0 16px;color:#334155;"><strong>Application tracking reference:</strong> ${escapeHtml(applicationReference)}</p>`
          : "") +
        paragraph("The school will communicate its decision after the review is complete. This message does not indicate admission.") +
        paragraph(`For admissions questions, contact <a style="color:#0369a1;" href="mailto:${escapeHtml(schoolEmail)}">${escapeHtml(schoolEmail)}</a>.`);
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${studentName},\n\nThank you for applying to ${schoolName}. Your application has been received and is pending school review.\n${applicationReference ? `Application tracking reference: ${applicationReference}\n` : ""}The school will communicate its decision after the review is complete. This message does not indicate admission.\n\nAdmissions contact: ${schoolEmail}`,
      };
    }
    case "student-application-admin": {
      const studentName = requiredString(values, "studentName");
      const applicationReference = requiredString(values, "applicationReference");
      const gradeLevel = requiredString(values, "gradeLevel");
      const reviewUrl = requiredString(values, "reviewUrl");
      let safeReviewUrl: URL;
      try {
        safeReviewUrl = new URL(reviewUrl);
        if (safeReviewUrl.protocol !== "https:" && safeReviewUrl.protocol !== "http:") {
          throw new Error("Unsupported protocol");
        }
      } catch {
        throw new EmailDeliveryError(
          "The Admin review link in the queued email is invalid.",
          false,
          false
        );
      }
      const subject = `New Student Application – ${schoolName}`;
      const content =
        paragraph("A new student application is awaiting school review.") +
        `<p style="margin:0 0 10px;color:#334155;"><strong>Applicant:</strong> ${escapeHtml(studentName)}</p>` +
        `<p style="margin:0 0 10px;color:#334155;"><strong>Application reference:</strong> ${escapeHtml(applicationReference)}</p>` +
        `<p style="margin:0 0 20px;color:#334155;"><strong>Grade level:</strong> ${escapeHtml(gradeLevel)}</p>` +
        `<p style="margin:0;"><a href="${escapeHtml(safeReviewUrl.toString())}" style="display:inline-block;background:#0369a1;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:8px;">Review application</a></p>`;
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `A new student application is awaiting review.\nApplicant: ${studentName}\nApplication reference: ${applicationReference}\nGrade level: ${gradeLevel}\nReview: ${safeReviewUrl.toString()}`,
      };
    }
    case "student-application-approved": {
      const studentName = requiredString(values, "studentName");
      const admissionNumber = requiredString(values, "admissionNumber");
      const gradeLevel = requiredString(values, "gradeLevel");
      const classArm = requiredString(values, "classArm");
      const applicationReference =
        typeof values.applicationReference === "string" &&
        values.applicationReference.trim()
          ? values.applicationReference
          : null;
      const subject = `Student Application Approved – ${schoolName}`;
      const content =
        paragraph(`Dear ${escapeHtml(studentName)},`) +
        paragraph("Your student application has been approved.") +
        (applicationReference
          ? `<p style="margin:0 0 10px;color:#334155;"><strong>Application reference:</strong> ${escapeHtml(applicationReference)}</p>`
          : "") +
        `<p style="margin:0 0 10px;color:#334155;"><strong>Admission number:</strong> ${escapeHtml(admissionNumber)}</p>` +
        `<p style="margin:0 0 10px;color:#334155;"><strong>Grade:</strong> ${escapeHtml(gradeLevel)}</p>` +
        `<p style="margin:0 0 16px;color:#334155;"><strong>Class arm:</strong> ${escapeHtml(classArm)}</p>` +
        paragraph("Please contact the school to confirm reporting arrangements and any next steps before attending.");
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${studentName},\n\nYour student application has been approved.${applicationReference ? `\nApplication reference: ${applicationReference}` : ""}\nAdmission number: ${admissionNumber}\nGrade: ${gradeLevel}\nClass arm: ${classArm}\n\nPlease contact the school to confirm reporting arrangements and next steps.\nSchool contact: ${schoolEmail}`,
      };
    }
    case "parent-student-application-approved": {
      const parentName = requiredString(values, "parentName");
      const studentName = requiredString(values, "studentName");
      const admissionNumber = requiredString(values, "admissionNumber");
      const applicationReference =
        typeof values.applicationReference === "string" &&
        values.applicationReference.trim()
          ? values.applicationReference
          : null;
      const gradeLevel = requiredString(values, "gradeLevel");
      const classArm = requiredString(values, "classArm");
      const subject = `Student Admission Approved – ${schoolName}`;
      const content =
        paragraph(`Dear ${escapeHtml(parentName)},`) +
        paragraph(`The student application for ${escapeHtml(studentName)} has been approved.`) +
        (applicationReference
          ? `<p style="margin:0 0 10px;color:#334155;"><strong>Application reference:</strong> ${escapeHtml(applicationReference)}</p>`
          : "") +
        `<p style="margin:0 0 10px;color:#334155;"><strong>Admission number:</strong> ${escapeHtml(admissionNumber)}</p>` +
        `<p style="margin:0 0 10px;color:#334155;"><strong>Grade:</strong> ${escapeHtml(gradeLevel)}</p>` +
        `<p style="margin:0 0 16px;color:#334155;"><strong>Class arm:</strong> ${escapeHtml(classArm)}</p>` +
        paragraph("Please contact the school to confirm reporting arrangements and any next steps before the student attends.");
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${parentName},\n\nThe student application for ${studentName} has been approved.${applicationReference ? `\nApplication reference: ${applicationReference}` : ""}\nAdmission number: ${admissionNumber}\nGrade: ${gradeLevel}\nClass arm: ${classArm}\n\nPlease contact the school to confirm reporting arrangements and next steps before the student attends.\nSchool contact: ${schoolEmail}`,
      };
    }
    case "student-application-rejected": {
      const studentName = requiredString(values, "studentName");
      const subject = `Student Application Update – ${schoolName}`;
      const content =
        paragraph(`Dear ${escapeHtml(studentName)},`) +
        paragraph("Thank you for your application. After review, the school is unable to approve it at this time.") +
        paragraph("For information or assistance, please contact the school. This notification does not include internal review notes.");
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${studentName},\n\nThank you for your application. After review, the school is unable to approve it at this time. For information or assistance, please contact the school at ${schoolEmail}.\n\nThis notification does not include internal review notes.`,
      };
    }
    case "teacher-application-received": {
      const applicantName = requiredString(values, "applicantName");
      const subject = `Teacher Application Received – ${schoolName}`;
      const content =
        paragraph(`Dear ${escapeHtml(applicantName)},`) +
        paragraph(`Your application to ${escapeHtml(schoolName)} has been received and is pending school review.`) +
        paragraph("The school will communicate its decision after the review is complete.");
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${applicantName},\n\nYour application to ${schoolName} has been received and is pending school review. The school will communicate its decision after the review is complete.\n\nContact: ${schoolEmail}`,
      };
    }
    case "parent-registration-otp": {
      const code = requiredString(values, "code");
      const expiryMinutes = requiredString(values, "expiryMinutes");
      const subject = `Parent Registration Verification – ${schoolName}`;
      const content =
        paragraph("Use this one-time code to verify the parent registration request:") +
        `<p style="margin:0 0 16px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#0b1b31;">${escapeHtml(code)}</p>` +
        paragraph(`This code expires in ${escapeHtml(expiryMinutes)} minutes. If you did not request this, you can ignore this email.`);
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Your parent registration verification code is ${code}. It expires in ${expiryMinutes} minutes. If you did not request this, ignore this email.`,
      };
    }
    case "parent-registration-approved": {
      const parentName = requiredString(values, "parentName");
      const subject = `Parent Registration Approved – ${schoolName}`;
      const content =
        paragraph(`Dear ${escapeHtml(parentName)},`) +
        paragraph("Your parent registration has been approved and your account is now active.") +
        paragraph("You can sign in using the credentials you created during registration. Contact the school if you need assistance.");
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${parentName},\n\nYour parent registration has been approved and your account is now active. You can sign in using the credentials you created during registration.\n\nContact: ${schoolEmail}`,
      };
    }
    case "parent-registration-rejected": {
      const parentName = requiredString(values, "parentName");
      const subject = `Parent Registration Update – ${schoolName}`;
      const content =
        paragraph(`Dear ${escapeHtml(parentName)},`) +
        paragraph("The school was unable to approve your parent registration at this time.") +
        paragraph("Please contact the school for assistance. Internal administrative notes are not included in this message.");
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${parentName},\n\nThe school was unable to approve your parent registration at this time. Please contact ${schoolEmail} for assistance. Internal administrative notes are not included.`,
      };
    }
    case "parent-student-linked": {
      const parentName = requiredString(values, "parentName");
      const studentName = requiredString(values, "studentName");
      const subject = `Student Linked to Parent Account – ${schoolName}`;
      const content =
        paragraph(`Dear ${escapeHtml(parentName)},`) +
        paragraph(`${escapeHtml(studentName)} has been associated with your parent account in the school records.`) +
        paragraph("Sign in to view the information available to your account, or contact the school if you believe this is incorrect.");
      return {
        subject,
        htmlContent: renderLayout(subject, content, configuration),
        textContent: `Dear ${parentName},\n\n${studentName} has been associated with your parent account in the school records. Sign in to view the information available to your account, or contact ${schoolEmail} if you believe this is incorrect.`,
      };
    }
  }
}
