import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { ParentRegistrationSchema } from "@/lib/parentRegistrationSchemas";
import {
  createOtpCode,
  enforceRateLimit,
  getClientAddress,
  hashOtp,
  normalizeEmail,
  normalizePhone,
  RateLimitExceededError,
} from "@/lib/parentRegistrationSecurity";
import { EmailNotificationStatus, EmailNotificationType } from "@prisma/client";
import { buildParentOtpEmail } from "@/lib/email/emailNotificationFactory";
import {
  enqueueEmailNotification,
  processEmailNotificationSafely,
} from "@/lib/email/emailQueueService";

const genericResponse = (requestId: string) =>
  NextResponse.json({ requestId }, { status: 202 });

export async function POST(request: NextRequest) {
  const clientAddress = getClientAddress(request.headers);

  try {
    await enforceRateLimit(`register:ip:${clientAddress}`, 10, 60 * 60 * 1000);

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 16_384) {
      return NextResponse.json(
        { error: "Registration details are too large." },
        { status: 413 }
      );
    }

    const bodyText = await request.text();
    if (bodyText.length > 16_384) {
      return NextResponse.json(
        { error: "Registration details are too large." },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(bodyText);
    } catch {
      return NextResponse.json(
        { error: "Check the registration details and try again." },
        { status: 400 }
      );
    }
    const parsed = ParentRegistrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Check the registration details and try again." },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const email = normalizeEmail(input.email);
    const phone = normalizePhone(input.phone);
    await enforceRateLimit(`register:email:${email}`, 3, 60 * 60 * 1000);

    const student = await prisma.student.findFirst({
      where: {
        admissionNumber: input.admissionNumber,
        user: { isActive: true, role: "STUDENT" },
      },
      select: {
        id: true,
        parents: { select: { id: true } },
      },
    });

    if (!student) {
      return genericResponse(randomUUID());
    }

    const existingRequest = await prisma.parentRegistrationRequest.findFirst({
      where: {
        studentId: student.id,
        email,
        status: { in: ["PENDING_OTP", "PENDING_REVIEW"] },
      },
      select: {
        id: true,
        status: true,
        trustedContact: {
          select: { id: true, type: true, value: true },
        },
      },
    });
    if (existingRequest) {
      const trustedContact = existingRequest.trustedContact;
      if (
        existingRequest.status === "PENDING_OTP" &&
        trustedContact?.type === "EMAIL" &&
        trustedContact.value === email
      ) {
        const trustedContactId = trustedContact.id;
        const trustedEmail = trustedContact.value;
        const otp = createOtpCode();
        const passwordHash = await bcrypt.hash(input.password, 12);
        const otpHash = hashOtp(existingRequest.id, otp);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        const emailNotificationId = await prisma.$transaction(async (transaction) => {
          const updateResult =
            await transaction.parentRegistrationRequest.updateMany({
              where: {
                id: existingRequest.id,
                status: "PENDING_OTP",
                trustedContactId,
              },
              data: {
                passwordHash,
                otpHash,
                otpExpiresAt: expiresAt,
                otpSentAt: null,
                otpAttempts: 0,
              },
            });
          if (updateResult.count !== 1) {
            return null;
          }

          await transaction.emailNotification.updateMany({
            where: {
              relatedEntityId: existingRequest.id,
              notificationType:
                EmailNotificationType.PARENT_REGISTRATION_OTP,
              status: EmailNotificationStatus.PENDING,
            },
            data: {
              status: EmailNotificationStatus.CANCELLED,
              nextRetryAt: null,
              lastError: "Superseded by a newer verification code.",
              isRetryable: false,
            },
          });
          return enqueueEmailNotification(
            transaction,
            buildParentOtpEmail({
              requestId: existingRequest.id,
              email: trustedEmail,
              name: input.fullName,
              code: otp,
              otpHash,
              expiresAt,
            })
          );
        });

        if (emailNotificationId) {
          await processEmailNotificationSafely(emailNotificationId);
        }
      }
      return genericResponse(existingRequest.id);
    }

    const trustedEmail = await prisma.trustedGuardianContact.findFirst({
      where: {
        studentId: student.id,
        type: "EMAIL",
        value: email,
      },
      select: { id: true, value: true },
    });
    const trustedPhone = trustedEmail
      ? null
      : await prisma.trustedGuardianContact.findFirst({
          where: {
            studentId: student.id,
            type: "PHONE",
            value: phone,
          },
          select: { id: true },
        });

    const canSendOtp = trustedEmail !== null;
    const otp = canSendOtp ? createOtpCode() : null;
    const passwordHash = await bcrypt.hash(input.password, 12);
    const registration = await prisma.$transaction(async (transaction) => {
      const created = await transaction.parentRegistrationRequest.create({
        data: {
          studentId: student.id,
          fullName: input.fullName,
          email,
          phone,
          address: input.address,
          bloodType: input.bloodType,
          passwordHash,
          status: canSendOtp ? "PENDING_OTP" : "PENDING_REVIEW",
          trustedContactId: trustedEmail?.id ?? trustedPhone?.id ?? null,
          otpHash: null,
          otpExpiresAt: null,
          otpSentAt: null,
        },
        select: { id: true },
      });

      let emailNotificationId: string | null = null;
      if (otp) {
        const otpHash = hashOtp(created.id, otp);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await transaction.parentRegistrationRequest.update({
          where: { id: created.id },
          data: {
            otpHash,
            otpExpiresAt: expiresAt,
            otpSentAt: null,
          },
        });
        if (!trustedEmail) {
          throw new Error("Trusted email contact could not be resolved.");
        }
        emailNotificationId = await enqueueEmailNotification(
          transaction,
          buildParentOtpEmail({
            requestId: created.id,
            email: trustedEmail.value,
            name: input.fullName,
            code: otp,
            otpHash,
            expiresAt,
          })
        );
      }

      return { ...created, emailNotificationId };
    });

    if (registration.emailNotificationId) {
      await processEmailNotificationSafely(registration.emailNotificationId);
    }

    return genericResponse(registration.id);
  } catch (error) {
    if (error instanceof RateLimitExceededError) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        { status: 429 }
      );
    }

    console.error("Parent registration request failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Registration could not be processed. Please try again later." },
      { status: 503 }
    );
  }
}
