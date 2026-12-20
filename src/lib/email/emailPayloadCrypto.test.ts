import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decryptParentOtpPayload,
  encryptParentOtpPayload,
} from "./emailPayloadCrypto";

describe("encrypted parent OTP outbox payload", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("encrypts the one-time code at rest and decrypts it for delivery", () => {
    vi.stubEnv("PARENT_REGISTRATION_SECRET", "test-only-registration-secret-long-enough");
    const otp = {
      code: "004201",
      otpHash: "one-way-digest",
      expiresAt: "2026-12-20T12:00:00.000Z",
    };

    const encrypted = encryptParentOtpPayload(otp);

    expect(JSON.stringify(encrypted)).not.toContain(otp.code);
    expect(decryptParentOtpPayload(encrypted)).toEqual(otp);
  });
});
