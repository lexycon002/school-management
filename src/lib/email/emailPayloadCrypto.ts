import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "crypto";
import type { Prisma } from "@prisma/client";
import { EmailDeliveryError } from "./emailTypes";

export type ParentOtpEmailPayload = {
  code: string;
  otpHash: string;
  expiresAt: string;
};

type EncryptedPayload = {
  version: 1;
  iv: string;
  authTag: string;
  ciphertext: string;
};

function getEncryptionKey(): Buffer {
  const registrationSecret = process.env.PARENT_REGISTRATION_SECRET;
  if (!registrationSecret || registrationSecret.length < 32) {
    throw new EmailDeliveryError(
      "Parent registration email encryption is not configured.",
      false,
      true
    );
  }

  return createHmac("sha256", registrationSecret)
    .update("school-management-email-payload-v1")
    .digest();
}

export function encryptParentOtpPayload(
  payload: ParentOtpEmailPayload
): Prisma.JsonObject {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);

  return {
    version: 1,
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decryptParentOtpPayload(
  payload: Prisma.JsonValue
): ParentOtpEmailPayload {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    payload.version !== 1 ||
    typeof payload.iv !== "string" ||
    typeof payload.authTag !== "string" ||
    typeof payload.ciphertext !== "string"
  ) {
    throw new EmailDeliveryError(
      "The queued parent verification email payload is invalid.",
      false,
      false
    );
  }

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(payload.iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
    const parsed: unknown = JSON.parse(decrypted);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("code" in parsed) ||
      typeof parsed.code !== "string" ||
      !("otpHash" in parsed) ||
      typeof parsed.otpHash !== "string" ||
      !("expiresAt" in parsed) ||
      typeof parsed.expiresAt !== "string"
    ) {
      throw new Error("Invalid encrypted parent verification payload");
    }

    return {
      code: parsed.code,
      otpHash: parsed.otpHash,
      expiresAt: parsed.expiresAt,
    };
  } catch (error) {
    if (error instanceof EmailDeliveryError) {
      throw error;
    }
    throw new EmailDeliveryError(
      "The queued parent verification email could not be decrypted.",
      false,
      true
    );
  }
}
