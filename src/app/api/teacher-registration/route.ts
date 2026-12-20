import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { TeacherRegistrationSchema } from "@/lib/applicationSchemas";
import {
  enforceRateLimit,
  getClientAddress,
  normalizeEmail,
  normalizePhone,
  RateLimitExceededError,
} from "@/lib/parentRegistrationSecurity";
import { buildTeacherApplicationReceivedEmail } from "@/lib/email/emailNotificationFactory";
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

export async function POST(request: NextRequest) {
  try {
    const clientAddress = getClientAddress(request.headers);
    await enforceRateLimit(`teacher-register:ip:${clientAddress}`, 8, 60 * 60 * 1000);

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

    const parsed = TeacherRegistrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Check the registration details and password confirmation." },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const email = normalizeEmail(input.email);
    const phone = normalizePhone(input.phone);
    await enforceRateLimit(`teacher-register:email:${email}`, 3, 60 * 60 * 1000);

    const duplicate = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) {
      return genericResponse();
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      const emailNotificationId = await prisma.$transaction(async (transaction) => {
        const applicant = await transaction.user.create({
          data: {
            username: email,
            email,
            phone: phone || null,
            password: passwordHash,
            name: input.fullName,
            role: UserRole.TEACHER,
            isActive: false,
            applicationStatus: "PENDING",
          },
          select: { id: true, name: true, email: true },
        });
        return enqueueEmailNotification(
          transaction,
          buildTeacherApplicationReceivedEmail({
            userId: applicant.id,
            email: applicant.email ?? email,
            applicantName: applicant.name ?? input.fullName,
          })
        );
      });
      await processEmailNotificationSafely(emailNotificationId);
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return genericResponse();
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

    console.error("Teacher registration request failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Registration could not be processed. Please try again later." },
      { status: 503 }
    );
  }
}
