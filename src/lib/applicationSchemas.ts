import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const passwordPair = {
  password: z
    .string()
    .min(12)
    .max(72)
    .refine((value) => new TextEncoder().encode(value).length <= 72, {
      message: "Password must not exceed 72 bytes",
    }),
  confirmPassword: z.string().min(1),
};

const phoneSchema = z
  .string()
  .trim()
  .max(32)
  .regex(/^\+?[0-9 ()-]*$/)
  .transform((value) => {
    const digits = value.replace(/\D/g, "");
    return value.startsWith("+") ? `+${digits}` : digits;
  })
  .refine((value) => {
    if (!value) return true;
    const digits = value.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }, "Enter a valid phone number");

export const StudentRegistrationSchema = z
  .object({
    firstName: z.string().trim().min(1).max(80),
    surname: z.string().trim().min(1).max(80),
    otherName: z.string().trim().max(80).optional().default(""),
    email: emailSchema,
    phone: phoneSchema.refine((value) => value.length > 0, "Phone is required"),
    birthday: z.coerce.date(),
    sex: z.enum(["MALE", "FEMALE"]),
    address: z.string().trim().min(1).max(250),
    gradeId: z.coerce.number().int().positive(),
    ...passwordPair,
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const TeacherRegistrationSchema = z
  .object({
    fullName: z.string().trim().min(3).max(160),
    email: emailSchema,
    phone: phoneSchema.optional().default(""),
    ...passwordPair,
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const ApplicationIdsSchema = z
  .array(z.string().trim().min(1).max(64))
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate application IDs");

export const ApplicationDecisionSchema = z
  .object({
    userId: z.string().trim().min(1).max(64),
    decision: z.enum(["APPROVE", "REJECT"]),
    reviewNote: z.string().trim().max(500).optional().default(""),
  })
  .refine((value) => value.decision !== "REJECT" || value.reviewNote.length > 0, {
    path: ["reviewNote"],
    message: "A reason is required when rejecting an application.",
  });

export const StudentApplicationDecisionSchema = ApplicationDecisionSchema
  .extend({
    assignmentReviewed: z.boolean().optional(),
    requestedClassId: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional(),
    requestedGradeId: z.coerce.number().int().positive().optional(),
    verifiedClassId: z.coerce.number().int().positive().optional(),
  })
  .superRefine((value, context) => {
    if (value.decision === "REJECT" && !value.reviewNote.trim()) {
      context.addIssue({
        code: "custom",
        path: ["reviewNote"],
        message: "A reason is required when rejecting an application.",
      });
    }

    if (value.decision !== "APPROVE") {
      return;
    }

    if (value.assignmentReviewed !== true) {
      context.addIssue({
        code: "custom",
        path: ["assignmentReviewed"],
        message: "Review and confirm the student's class and grade before approval.",
      });
    }

    for (const field of [
      "requestedClassId",
      "requestedGradeId",
      "verifiedClassId",
    ] as const) {
      if (value[field] === undefined) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: "Select and confirm a valid class and grade.",
        });
      }
    }
  });

export const StudentApplicationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  search: z.string().trim().max(120).default(""),
  status: z
    .enum(["ALL", "PENDING", "APPROVED", "REJECTED"])
    .default("PENDING"),
});

export const BulkApplicationDecisionSchema = z
  .object({
    userIds: ApplicationIdsSchema,
    decision: z.enum(["APPROVE", "REJECT"]),
    reviewNote: z.string().trim().max(500).optional().default(""),
  })
  .refine((value) => value.decision !== "REJECT" || value.reviewNote.length > 0, {
    path: ["reviewNote"],
    message: "A reason is required when rejecting applications.",
  });

export const StudentApplicationEditSchema = z.object({
  userId: z.string().trim().min(1).max(64),
  firstName: z.string().trim().min(1).max(80),
  surname: z.string().trim().min(1).max(80),
  otherName: z.string().trim().max(80).optional().default(""),
  email: emailSchema,
  phone: phoneSchema.refine((value) => value.length > 0, "Phone is required"),
  birthday: z.coerce.date(),
  sex: z.enum(["MALE", "FEMALE"]),
  address: z.string().trim().min(1).max(250),
});

export type StudentRegistrationInput = z.infer<typeof StudentRegistrationSchema>;
export type TeacherRegistrationInput = z.infer<typeof TeacherRegistrationSchema>;
export type ApplicationDecisionInput = z.infer<typeof ApplicationDecisionSchema>;
export type StudentApplicationDecisionInput = z.infer<typeof StudentApplicationDecisionSchema>;
export type StudentApplicationQueryInput = z.infer<typeof StudentApplicationQuerySchema>;
export type BulkApplicationDecisionInput = z.infer<typeof BulkApplicationDecisionSchema>;
export type StudentApplicationEditInput = z.infer<typeof StudentApplicationEditSchema>;
