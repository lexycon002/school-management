import { z } from "zod";

const phoneSchema = z
  .string()
  .trim()
  .min(7)
  .max(32)
  .regex(/^\+?[0-9 ()-]+$/)
  .transform((value) => {
    const digits = value.replace(/\D/g, "");
    return value.startsWith("+") ? `+${digits}` : digits;
  })
  .refine((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }, "Enter a valid phone number");

export const ParentRegistrationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .refine((value) => value.split(/\s+/).length >= 2, "Enter your first and last name"),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  phone: phoneSchema,
  address: z.string().trim().min(1).max(250),
  bloodType: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]),
  password: z
    .string()
    .min(12)
    .max(72)
    .refine((value) => new TextEncoder().encode(value).length <= 72, {
      message: "Password must not exceed 72 bytes",
    }),
  admissionNumber: z.string().trim().min(1).max(64),
});

export const ParentOtpVerificationSchema = z.object({
  requestId: z.string().min(1).max(64),
  code: z.string().regex(/^\d{6}$/),
});

export const TrustedGuardianContactSchema = z.object({
  admissionNumber: z.string().trim().min(1).max(64),
  type: z.enum(["EMAIL", "PHONE"]),
  value: z.string().trim().min(3).max(254),
});

export const ParentRegistrationReviewSchema = z
  .object({
    requestId: z.string().min(1).max(64),
    decision: z.enum(["APPROVE", "REJECT"]),
    reviewNote: z.string().trim().max(500).optional(),
  })
  .refine(
    (value) => value.decision !== "REJECT" || Boolean(value.reviewNote),
    { message: "A reason is required when rejecting a request." }
  );

export type ParentRegistrationInput = z.infer<typeof ParentRegistrationSchema>;
export type ParentOtpVerificationInput = z.infer<typeof ParentOtpVerificationSchema>;
export type TrustedGuardianContactInput = z.infer<typeof TrustedGuardianContactSchema>;
export type ParentRegistrationReviewInput = z.infer<typeof ParentRegistrationReviewSchema>;
