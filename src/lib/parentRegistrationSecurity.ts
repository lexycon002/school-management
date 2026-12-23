import { createHmac, randomInt, timingSafeEqual } from "crypto";
import prisma from "@/lib/prisma";
import { UserRole } from "@prisma/client";
import { requireActiveAccount } from "@/lib/authorization";

export class RateLimitExceededError extends Error {
  constructor() {
    super("Rate limit exceeded");
    this.name = "RateLimitExceededError";
  }
}

export type RateLimitOperationStage =
  | "CLEANUP_EXPIRED_RECORDS"
  | "TRANSACTION_ACQUISITION"
  | "RATE_LIMIT_UPSERT"
  | "RATE_LIMIT_ROW_LOCK"
  | "RATE_LIMIT_RESET"
  | "RATE_LIMIT_INCREMENT"
  | "TRANSACTION_CALLBACK_COMPLETE"
  | "TRANSACTION_COMMIT_SUCCESS";

function reportRateLimitOperationStage(
  callback: ((stage: RateLimitOperationStage) => void) | undefined,
  stage: RateLimitOperationStage
): void {
  try {
    callback?.(stage);
  } catch {
    // Diagnostic failures must not change rate-limit behavior.
  }
}

function registrationSecret(): string {
  const secret = process.env.PARENT_REGISTRATION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("PARENT_REGISTRATION_SECRET must contain at least 32 characters");
  }
  return secret;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return phone.trim().startsWith("+") ? `+${digits}` : digits;
}

function digest(value: string): string {
  return createHmac("sha256", registrationSecret()).update(value).digest("hex");
}

export function createOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOtp(requestId: string, code: string): string {
  return digest(`parent-registration-otp:${requestId}:${code}`);
}

export function isOtpValid(requestId: string, code: string, storedHash: string): boolean {
  const candidate = Buffer.from(hashOtp(requestId, code), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export function getRateLimitKey(bucket: string): string {
  return digest(`parent-registration-rate-limit:${bucket}`);
}

export async function enforceRateLimit(
  bucket: string,
  maximumHits: number,
  windowMilliseconds: number,
  onOperationStage?: (stage: RateLimitOperationStage) => void
): Promise<void> {
  const key = getRateLimitKey(bucket);
  if (randomInt(0, 100) === 0) {
    reportRateLimitOperationStage(onOperationStage, "CLEANUP_EXPIRED_RECORDS");
    await prisma.parentRegistrationRateLimit.deleteMany({
      where: { windowStartedAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    });
  }

  reportRateLimitOperationStage(onOperationStage, "TRANSACTION_ACQUISITION");
  const allowed = await prisma.$transaction(async (transaction) => {
    reportRateLimitOperationStage(onOperationStage, "RATE_LIMIT_UPSERT");
    await transaction.parentRegistrationRateLimit.upsert({
      where: { key },
      create: { key },
      update: {},
    });

    reportRateLimitOperationStage(onOperationStage, "RATE_LIMIT_ROW_LOCK");
    const [record] = await transaction.$queryRaw<
      Array<{ hits: number; windowStartedAt: Date }>
    >`
      SELECT "hits", "windowStartedAt"
      FROM "ParentRegistrationRateLimit"
      WHERE "key" = ${key}
      FOR UPDATE
    `;

    if (!record) {
      throw new Error("Rate-limit record could not be loaded");
    }

    const now = new Date();
    if (now.getTime() - record.windowStartedAt.getTime() >= windowMilliseconds) {
      reportRateLimitOperationStage(onOperationStage, "RATE_LIMIT_RESET");
      await transaction.parentRegistrationRateLimit.update({
        where: { key },
        data: { windowStartedAt: now, hits: 1 },
      });
      reportRateLimitOperationStage(
        onOperationStage,
        "TRANSACTION_CALLBACK_COMPLETE"
      );
      return true;
    }

    if (record.hits >= maximumHits) {
      reportRateLimitOperationStage(
        onOperationStage,
        "TRANSACTION_CALLBACK_COMPLETE"
      );
      return false;
    }

    reportRateLimitOperationStage(onOperationStage, "RATE_LIMIT_INCREMENT");
    await transaction.parentRegistrationRateLimit.update({
      where: { key },
      data: { hits: { increment: 1 } },
    });
    reportRateLimitOperationStage(
      onOperationStage,
      "TRANSACTION_CALLBACK_COMPLETE"
    );
    return true;
  });

  reportRateLimitOperationStage(onOperationStage, "TRANSACTION_COMMIT_SUCCESS");

  if (!allowed) {
    throw new RateLimitExceededError();
  }
}

export function getClientAddress(headers: Headers): string {
  const trustedProxyAddress = headers.get("x-real-ip")?.trim();
  if (trustedProxyAddress) {
    return trustedProxyAddress;
  }

  const forwardedAddresses = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((address) => address.trim())
    .filter(Boolean);

  return forwardedAddresses?.at(-1) ?? "unknown";
}

export async function requireActiveAdministrator(): Promise<string> {
  const administrator = await requireActiveAccount([UserRole.ADMIN]);
  return administrator.id;
}
