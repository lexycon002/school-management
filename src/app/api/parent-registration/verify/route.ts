import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { ParentOtpVerificationSchema } from "@/lib/parentRegistrationSchemas";
import { approveParentRegistration } from "@/lib/parentRegistrationWorkflow";
import {
  enforceRateLimit,
  getClientAddress,
  isOtpValid,
  RateLimitExceededError,
} from "@/lib/parentRegistrationSecurity";
import { buildParentRegistrationDecisionEmail } from "@/lib/email/emailNotificationFactory";
import {
  enqueueEmailNotification,
  processEmailNotificationSafely,
} from "@/lib/email/emailQueueService";

const waitingResponse = () => NextResponse.json({ outcome: "pending" });

export async function POST(request: NextRequest) {
  const clientAddress = getClientAddress(request.headers);

  try {
    await enforceRateLimit(`verify:ip:${clientAddress}`, 15, 60 * 60 * 1000);

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 4_096) {
      return NextResponse.json(
        { error: "Verification details are too large." },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      const bodyText = await request.text();
      if (bodyText.length > 4_096) {
        return NextResponse.json(
          { error: "Verification details are too large." },
          { status: 413 }
        );
      }
      body = JSON.parse(bodyText);
    } catch {
      return NextResponse.json(
        { error: "Enter the six-digit verification code." },
        { status: 400 }
      );
    }
    const parsed = ParentOtpVerificationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter the six-digit verification code." },
        { status: 400 }
      );
    }

    const { requestId, code } = parsed.data;
    await enforceRateLimit(`verify:request:${requestId}`, 8, 60 * 60 * 1000);

    const outcome = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "ParentRegistrationRequest"
        WHERE "id" = ${requestId}
        FOR UPDATE
      `;

      const registration = await transaction.parentRegistrationRequest.findUnique({
        where: { id: requestId },
        include: { trustedContact: true },
      });

      if (
        !registration ||
        registration.status !== "PENDING_OTP" ||
        !registration.otpHash ||
        !registration.otpExpiresAt
      ) {
        return { status: "pending" as const };
      }

      if (
        registration.otpExpiresAt <= new Date() ||
        registration.otpAttempts >= 5
      ) {
        await transaction.parentRegistrationRequest.update({
          where: { id: registration.id },
          data: {
            status: "EXPIRED",
            passwordHash: null,
            otpHash: null,
            otpExpiresAt: null,
          },
        });
        return { status: "pending" as const };
      }

      if (!isOtpValid(registration.id, code, registration.otpHash)) {
        const attempts = registration.otpAttempts + 1;
        await transaction.parentRegistrationRequest.update({
          where: { id: registration.id },
          data: {
            otpAttempts: attempts,
            ...(attempts >= 5
              ? {
                  status: "EXPIRED",
                  passwordHash: null,
                  otpHash: null,
                  otpExpiresAt: null,
                }
              : {}),
          },
        });
        return { status: "pending" as const };
      }

      const verified = await transaction.parentRegistrationRequest.update({
        where: { id: registration.id },
        data: {
          status: "PENDING_REVIEW",
          verifiedAt: new Date(),
          otpHash: null,
          otpExpiresAt: null,
          otpAttempts: 0,
        },
      });

      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Student"
        WHERE "id" = ${registration.studentId}
        FOR UPDATE
      `;

      const approvedStudent = await transaction.student.findUnique({
        where: { id: registration.studentId },
        select: { parents: { select: { id: true } } },
      });
      const trustedEmailStillMatches =
        registration.trustedContact?.type === "EMAIL" &&
        registration.trustedContact.value === registration.email;
      const automaticApprovalEnabled =
        process.env.PARENT_REGISTRATION_AUTO_APPROVE === "true";

      if (
        automaticApprovalEnabled &&
        trustedEmailStillMatches &&
        approvedStudent?.parents.length === 0
      ) {
        const requestWithCredential = {
          ...verified,
          passwordHash: registration.passwordHash,
        };
        if (requestWithCredential.passwordHash) {
          await approveParentRegistration(
            transaction,
            requestWithCredential,
            null,
            null
          );
          const emailNotificationId = await enqueueEmailNotification(
            transaction,
            buildParentRegistrationDecisionEmail({
              requestId: registration.id,
              email: registration.email,
              parentName: registration.fullName,
              decision: "APPROVED",
            })
          );
          return { status: "approved" as const, emailNotificationId };
        }
      }

      return { status: "pending" as const };
    });

    if (outcome.status === "approved") {
      await processEmailNotificationSafely(outcome.emailNotificationId);
      return NextResponse.json({ outcome: "approved" });
    }
    return waitingResponse();
  } catch (error) {
    if (error instanceof RateLimitExceededError) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        { status: 429 }
      );
    }

    console.error("Parent registration verification failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Verification could not be processed. Please try again later." },
      { status: 503 }
    );
  }
}
