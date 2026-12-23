import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  bcryptHash,
  emailQueue,
  notificationFactory,
  security,
  prisma,
  transaction,
} = vi.hoisted(() => {
  const transaction = {
    $queryRaw: vi.fn(),
    grade: { findUnique: vi.fn() },
    user: { create: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn(),
    user: { findFirst: vi.fn() },
    student: { findFirst: vi.fn() },
  };
  return {
    bcryptHash: vi.fn(),
    security: {
      enforceRateLimit: vi.fn(),
      getClientAddress: vi.fn(),
      normalizeEmail: vi.fn(),
      normalizePhone: vi.fn(),
      RateLimitExceededError: class RateLimitExceededError extends Error {},
    },
    emailQueue: {
      enqueueEmailNotification: vi.fn(),
      processEmailNotificationSafely: vi.fn(),
    },
    notificationFactory: {
      buildStudentApplicationReceivedEmails: vi.fn(),
    },
    prisma,
    transaction,
  };
});

vi.mock("@/lib/prisma", () => ({ default: prisma }));
vi.mock("bcryptjs", () => ({ default: { hash: bcryptHash } }));
vi.mock("@/lib/parentRegistrationSecurity", () => security);
vi.mock("@/lib/email/emailQueueService", () => emailQueue);
vi.mock("@/lib/email/emailNotificationFactory", () => notificationFactory);

import { NextRequest } from "next/server";
import { POST } from "./route";

const gradeFixtures = [
  { id: 21, displayName: "JSS 1" },
  { id: 22, displayName: "JSS 2" },
  { id: 23, displayName: "JSS 3" },
  { id: 24, displayName: "SS 1" },
  { id: 25, displayName: "SS 2" },
  { id: 26, displayName: "SS 3" },
];

function registrationRequest(
  gradeId: number | string,
  overrides: Record<string, unknown> = {}
) {
  return new NextRequest("http://localhost/api/student-registration", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      firstName: "Amina",
      surname: "Applicant",
      otherName: "",
      email: "amina@example.test",
      phone: "+2348012345678",
      birthday: "2010-03-04",
      sex: "FEMALE",
      address: "Lagos",
      gradeId,
      password: "A-strong-password-123",
      confirmPassword: "A-strong-password-123",
      ...overrides,
    }),
  });
}

describe("student registration by intended grade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    security.getClientAddress.mockReturnValue("127.0.0.1");
    security.enforceRateLimit.mockResolvedValue(undefined);
    security.normalizeEmail.mockReturnValue("amina@example.test");
    security.normalizePhone.mockReturnValue("+2348012345678");
    notificationFactory.buildStudentApplicationReceivedEmails.mockReturnValue([
      { idempotencyKey: "student-confirmation" },
      { idempotencyKey: "school-notice" },
    ]);
    emailQueue.enqueueEmailNotification
      .mockResolvedValueOnce("email-1")
      .mockResolvedValueOnce("email-2");
    emailQueue.processEmailNotificationSafely.mockResolvedValue(undefined);
    bcryptHash.mockResolvedValue("hashed-password");
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.student.findFirst.mockResolvedValue(null);
    transaction.$queryRaw.mockResolvedValue([{ value: BigInt(31) }]);
    transaction.grade.findUnique.mockImplementation(
      async ({ where }: { where: { id: number } }) => ({
        id: where.id,
        level: where.id - 20,
        isActive: true,
      })
    );
    transaction.user.create.mockResolvedValue({
      id: "student-user-1",
      email: "amina@example.test",
      name: "Amina",
      student: {
        applicationReference: "STU-2026-000031",
        surname: "Applicant",
        otherName: null,
      },
    });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
  });

  it.each(gradeFixtures)(
    "registers using the existing active grade $displayName ($id)",
    async ({ id }) => {
      const response = await POST(registrationRequest(id));
      const responseBody = await response.json();
      const acknowledgementInput =
        notificationFactory.buildStudentApplicationReceivedEmails.mock.calls[0][0];

      expect(response.status).toBe(202);
      expect(responseBody).toMatchObject({
        applicationReference: "STU-2026-000031",
      });
      expect(acknowledgementInput.applicationReference).toBe(
        responseBody.applicationReference
      );
      expect(transaction.grade.findUnique).toHaveBeenCalledWith({
        where: { id },
        select: { id: true, level: true, isActive: true },
      });
      expect(transaction.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            role: "STUDENT",
            applicationStatus: "PENDING",
            isActive: false,
            student: {
              create: expect.objectContaining({
                applicationReference: "STU-2026-000031",
                gradeId: id,
                classId: null,
              }),
            },
          }),
        })
      );
      expect(notificationFactory.buildStudentApplicationReceivedEmails).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "student-user-1",
          gradeLevel: id - 20,
          applicationReference: "STU-2026-000031",
        })
      );
      expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(2);
      expect(emailQueue.processEmailNotificationSafely).toHaveBeenCalledTimes(2);
    }
  );

  it("returns a distinct application reference from the application-reference sequence", async () => {
    transaction.$queryRaw
      .mockResolvedValueOnce([{ value: BigInt(31) }])
      .mockResolvedValueOnce([{ value: BigInt(32) }]);
    transaction.user.create
      .mockResolvedValueOnce({
        id: "student-user-1",
        email: "amina@example.test",
        name: "Amina",
        student: {
          applicationReference: "STU-2026-000031",
          surname: "Applicant",
          otherName: null,
        },
      })
      .mockResolvedValueOnce({
        id: "student-user-2",
        email: "amina@example.test",
        name: "Amina",
        student: {
          applicationReference: "STU-2026-000032",
          surname: "Applicant",
          otherName: null,
        },
      });
    emailQueue.enqueueEmailNotification.mockResolvedValue("email-queued");

    const first = await POST(registrationRequest(gradeFixtures[0].id));
    const second = await POST(registrationRequest(gradeFixtures[0].id));

    expect(await first.json()).toMatchObject({
      applicationReference: "STU-2026-000031",
    });
    expect(await second.json()).toMatchObject({
      applicationReference: "STU-2026-000032",
    });
    expect(transaction.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("keeps a successful registration successful when post-commit email processing fails", async () => {
    emailQueue.processEmailNotificationSafely.mockResolvedValue(undefined);

    const response = await POST(registrationRequest(gradeFixtures[0].id));

    expect(response.status).toBe(202);
    expect(transaction.user.create).toHaveBeenCalledTimes(1);
    expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(2);
  });

  it("reports missing required fields without opening a transaction", async () => {
    const response = await POST(
      registrationRequest(gradeFixtures[0].id, { phone: undefined })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("phone number"),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects malformed and nonexistent grades without creating an account", async () => {
    const malformed = await POST(registrationRequest("not-a-grade"));
    expect(malformed.status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();

    transaction.grade.findUnique.mockResolvedValueOnce(null);
    const nonexistent = await POST(registrationRequest(999));
    expect(nonexistent.status).toBe(400);
    expect(await nonexistent.json()).toMatchObject({
      error: "Select an active grade level from the registration list.",
    });
    expect(transaction.user.create).not.toHaveBeenCalled();

    transaction.grade.findUnique.mockResolvedValueOnce({
      id: 27,
      level: 7,
      isActive: true,
    });
    const unsupported = await POST(registrationRequest(27));
    expect(unsupported.status).toBe(400);
    expect(transaction.user.create).not.toHaveBeenCalled();

    transaction.grade.findUnique.mockResolvedValueOnce({
      id: gradeFixtures[0].id,
      level: 1,
      isActive: false,
    });
    const inactive = await POST(registrationRequest(gradeFixtures[0].id));
    expect(inactive.status).toBe(400);
    expect(transaction.user.create).not.toHaveBeenCalled();
  });

  it("returns an understandable conflict for an existing email", async () => {
    prisma.user.findFirst.mockResolvedValueOnce({ id: "existing-user" });

    const response = await POST(registrationRequest(gradeFixtures[0].id));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("already use those contact details"),
    });
    expect(bcryptHash).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns an understandable conflict for an existing student phone", async () => {
    prisma.student.findFirst.mockResolvedValueOnce({ id: "existing-student" });

    const response = await POST(registrationRequest(gradeFixtures[0].id));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("already use those contact details"),
    });
    expect(bcryptHash).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does not turn a concurrent unique-contact conflict into a success response", async () => {
    transaction.user.create.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint failed"), {
        code: "P2002",
        meta: { target: ["Student_phone_key"] },
      })
    );

    const response = await POST(registrationRequest(gradeFixtures[0].id));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("contact details"),
    });
    expect(emailQueue.enqueueEmailNotification).not.toHaveBeenCalled();
  });

  it("does not misreport unrelated unique database failures as contact conflicts", async () => {
    transaction.user.create.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint failed"), {
        code: "P2002",
        meta: { target: ["Student_applicationReference_key"] },
      })
    );

    const response = await POST(registrationRequest(gradeFixtures[0].id));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("temporarily unavailable"),
    });
  });

  it("keeps a rate-limited registration from reaching the database", async () => {
    security.enforceRateLimit.mockRejectedValueOnce(
      new security.RateLimitExceededError()
    );

    const response = await POST(registrationRequest(gradeFixtures[0].id));

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: "Too many attempts. Please try again later.",
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
