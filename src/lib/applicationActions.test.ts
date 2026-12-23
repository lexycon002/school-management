import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  adminCheck,
  emailQueue,
  logActivity,
  notificationFactory,
  prisma,
  transaction,
} = vi.hoisted(() => {
  const transaction = {
    $queryRaw: vi.fn(),
    user: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    student: { update: vi.fn() },
    class: { findFirst: vi.fn() },
    academicSession: { findFirst: vi.fn() },
    teacher: { upsert: vi.fn() },
  };
  const prisma = {
    $transaction: vi.fn(),
    user: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    class: { findMany: vi.fn() },
    grade: { findMany: vi.fn() },
  };
  return {
    adminCheck: vi.fn(),
    emailQueue: {
      enqueueEmailNotification: vi.fn(),
      processEmailNotificationSafely: vi.fn(),
    },
    logActivity: vi.fn(),
    notificationFactory: {
      buildStudentDecisionEmail: vi.fn(),
      buildParentStudentApprovalEmail: vi.fn(),
    },
    prisma,
    transaction,
  };
});

vi.mock("@/lib/authorization", () => ({
  requireActiveAccount: adminCheck,
}));
vi.mock("@/lib/prisma", () => ({ default: prisma }));
vi.mock("@/lib/activityLogService", () => ({
  writeActivityLog: logActivity,
}));
vi.mock("@/lib/email/emailQueueService", () => emailQueue);
vi.mock("@/lib/email/emailNotificationFactory", () => notificationFactory);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  listStudentVerificationPage,
  reviewStudentApplication,
} from "./applicationActions";

const approvedAssignment = {
  userId: "student-user-1",
  decision: "APPROVE",
  reviewNote: "Verified documents.",
  assignmentReviewed: true,
  requestedClassId: null,
  requestedGradeId: 3,
  verifiedClassId: 12,
};

describe("Student application verification actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminCheck.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    transaction.$queryRaw.mockImplementation(
      async (query: TemplateStringsArray) =>
        query.join("").includes("AdmissionNumberCounter")
        ? [{ assignedNumber: 1 }]
        : []
    );
    transaction.user.findFirst.mockResolvedValue({
      id: "student-user-1",
      isActive: false,
      name: "Amina",
      email: "amina@example.test",
      student: {
        id: "student-1",
        applicationReference: "STU-2026-000001",
        admissionNumber: null,
        classId: null,
        gradeId: 3,
        surname: "Applicant",
        otherName: null,
        grade: { level: 3 },
        parents: [
          {
            id: "parent-1",
            surname: "Guardian",
            user: { email: "guardian@example.test", name: "Fatima" },
          },
        ],
      },
    });
    transaction.class.findFirst.mockResolvedValue({ id: 12, name: "JSS3A" });
    transaction.academicSession.findFirst.mockResolvedValue({
      startDate: new Date("2026-09-01T00:00:00.000Z"),
    });
    transaction.student.update.mockResolvedValue({});
    transaction.user.updateMany.mockResolvedValue({ count: 1 });
    logActivity.mockResolvedValue(undefined);
    notificationFactory.buildStudentDecisionEmail.mockReturnValue({
      idempotencyKey: "student-decision",
    });
    notificationFactory.buildParentStudentApprovalEmail.mockReturnValue({
      idempotencyKey: "parent-decision",
    });
    emailQueue.enqueueEmailNotification.mockResolvedValue("email-1");
    emailQueue.processEmailNotificationSafely.mockResolvedValue(undefined);
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
  });

  it("requires Admin authorization before listing applications", async () => {
    adminCheck.mockRejectedValueOnce(new Error("unauthorized"));

    await expect(
      listStudentVerificationPage({ page: 1, status: "PENDING" })
    ).rejects.toThrow("unauthorized");
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });

  it("requires Admin authorization before reviewing an application", async () => {
    adminCheck.mockRejectedValueOnce(new Error("unauthorized"));

    await expect(
      reviewStudentApplication(approvedAssignment)
    ).rejects.toThrow("unauthorized");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("denies a student-role account approval access before opening a transaction", async () => {
    adminCheck.mockRejectedValueOnce(
      new Error("A student account is not authorized to review applications.")
    );

    await expect(
      reviewStudentApplication(approvedAssignment)
    ).rejects.toThrow("not authorized");
    expect(adminCheck).toHaveBeenCalledWith(["ADMIN"]);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("paginates and filters student applications on the server", async () => {
    prisma.user.count
      .mockResolvedValueOnce(25)
      .mockResolvedValueOnce(50)
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(20)
      .mockResolvedValueOnce(20)
      .mockResolvedValueOnce(2);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.class.findMany.mockResolvedValue([]);
    prisma.grade.findMany.mockResolvedValue([]);

    const result = await listStudentVerificationPage({
      page: 2,
      search: "Ada Lovelace",
      status: "APPROVED",
    });

    expect(result).toMatchObject({
      success: true,
      data: { page: 2, total: 25, totalPages: 2, pageSize: 20 },
    });
    const query = prisma.user.findMany.mock.calls[0][0];
    expect(query).toMatchObject({ skip: 20, take: 20 });
    expect(query.where).toMatchObject({
      role: "STUDENT",
      AND: [
        { applicationStatus: "APPROVED" },
        { OR: expect.arrayContaining([{ name: expect.any(Object) }]) },
        {
          OR: expect.arrayContaining([
            {
              student: {
                is: {
                  OR: expect.arrayContaining([
                    { surname: expect.any(Object) },
                    { admissionNumber: expect.any(Object) },
                  ]),
                },
              },
            },
          ]),
        },
      ],
    });
    expect(prisma.class.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, grade: { is: { isActive: true } } },
      })
    );
  });

  it("lists a pending grade-only student for Admin verification", async () => {
    const pendingApplication = {
      id: "student-user-2",
      name: "Amina",
      email: "amina@example.test",
      phone: "+2348012345678",
      applicationStatus: "PENDING",
      isActive: false,
      student: {
        id: "student-2",
        classId: null,
        gradeId: 21,
        grade: { id: 21, level: 1, displayName: "JSS1", isActive: true },
      },
    };
    prisma.user.count.mockResolvedValue(1);
    prisma.user.findMany.mockResolvedValue([pendingApplication]);
    prisma.class.findMany.mockResolvedValue([]);

    const result = await listStudentVerificationPage({
      page: 1,
      search: "",
      status: "PENDING",
    });

    expect(result).toMatchObject({
      success: true,
      data: { applications: [pendingApplication] },
    });
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          role: "STUDENT",
          AND: [{ applicationStatus: "PENDING" }],
        },
        select: expect.objectContaining({
          student: {
            select: expect.objectContaining({
              classId: true,
              gradeId: true,
            }),
          },
        }),
      })
    );
  });

  it("does not approve without explicit assignment review", async () => {
    const result = await reviewStudentApplication({
      ...approvedAssignment,
      assignmentReviewed: false,
    });

    expect(result).toMatchObject({ success: false });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("does not approve a grade-only application until a class arm is selected", async () => {
    const result = await reviewStudentApplication({
      userId: "student-user-1",
      decision: "APPROVE",
      assignmentReviewed: true,
      requestedClassId: null,
      requestedGradeId: 3,
      reviewNote: "",
    });

    expect(result).toMatchObject({ success: false });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects stale assignments and class arms outside the applicant's grade", async () => {
    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      isActive: false,
      student: { id: "student-1", classId: 10, gradeId: 2 },
    });
    const stale = await reviewStudentApplication(approvedAssignment);
    expect(stale).toMatchObject({ success: false });
    expect(transaction.class.findFirst).not.toHaveBeenCalled();

    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      isActive: false,
      student: { id: "student-1", classId: null, gradeId: 3 },
    });
    transaction.class.findFirst.mockResolvedValueOnce(null);
    const invalidPair = await reviewStudentApplication(approvedAssignment);
    expect(invalidPair).toMatchObject({ success: false });
    expect(transaction.class.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 12,
          gradeId: 3,
          isActive: true,
          grade: { is: { isActive: true } },
        },
      })
    );
    expect(transaction.student.update).not.toHaveBeenCalled();
    expect(transaction.user.updateMany).not.toHaveBeenCalled();
  });

  it("does not approve when no active academic session can supply the enrollment year", async () => {
    transaction.academicSession.findFirst.mockResolvedValueOnce(null);

    const result = await reviewStudentApplication(approvedAssignment);

    expect(result).toEqual({
      success: false,
      error:
        "An active academic session is required to assign an admission number.",
    });
    expect(transaction.student.update).not.toHaveBeenCalled();
    expect(transaction.user.updateMany).not.toHaveBeenCalled();
    expect(emailQueue.enqueueEmailNotification).not.toHaveBeenCalled();
  });

  it("allows the final safe admission number and commits it", async () => {
    transaction.$queryRaw.mockImplementation(
      async (query: TemplateStringsArray) => {
        if (!query.join("").includes("AdmissionNumberCounter")) {
          return [];
        }
        expect(query.join("")).toContain(
          '"nextNumber" < 2147483647'
        );
        return [{ assignedNumber: 2147483646 }];
      }
    );

    const result = await reviewStudentApplication(approvedAssignment);

    expect(result).toEqual({ success: true });
    expect(transaction.student.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          admissionNumber: "FGCI/2026/2147483646",
        }),
      })
    );
  });

  it("returns a controlled error when the admission counter is exhausted", async () => {
    transaction.$queryRaw.mockImplementation(
      async (query: TemplateStringsArray) => {
        if (!query.join("").includes("AdmissionNumberCounter")) {
          return [];
        }
        expect(query.join("")).toContain(
          '"nextNumber" < 2147483647'
        );
        return [];
      }
    );

    const result = await reviewStudentApplication(approvedAssignment);

    expect(result).toEqual({
      success: false,
      error: "Admission numbers for the 2026 enrollment year are exhausted.",
    });
    expect(transaction.student.update).not.toHaveBeenCalled();
    expect(transaction.user.updateMany).not.toHaveBeenCalled();
    expect(emailQueue.enqueueEmailNotification).not.toHaveBeenCalled();
  });

  it("does not approve an application without its Student record", async () => {
    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      isActive: false,
      student: null,
    });

    const result = await reviewStudentApplication(approvedAssignment);

    expect(result).toMatchObject({ success: false });
    expect(transaction.student.update).not.toHaveBeenCalled();
    expect(transaction.user.updateMany).not.toHaveBeenCalled();
  });

  it("requires an inactive account for approval but safely deactivates an active pending rejection", async () => {
    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      isActive: true,
      student: { id: "student-1", classId: null, gradeId: 3 },
    });
    const approval = await reviewStudentApplication(approvedAssignment);
    expect(approval).toMatchObject({ success: false });
    expect(transaction.class.findFirst).not.toHaveBeenCalled();
    expect(transaction.user.updateMany).not.toHaveBeenCalled();

    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      isActive: true,
      student: null,
    });
    const rejection = await reviewStudentApplication({
      userId: "student-user-1",
      decision: "REJECT",
      reviewNote: "Account state is inconsistent.",
    });
    expect(rejection).toEqual({ success: true });
    expect(transaction.user.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({ isActive: false }),
        data: expect.objectContaining({
          applicationStatus: "REJECTED",
          isActive: false,
        }),
      })
    );
  });

  it("prevents self-approval and rejects a rejection without a reason", async () => {
    adminCheck.mockResolvedValueOnce({
      id: "student-user-1",
      role: "ADMIN",
    });
    const selfReview = await reviewStudentApplication(approvedAssignment);
    expect(selfReview).toMatchObject({ success: false });
    expect(prisma.$transaction).not.toHaveBeenCalled();

    const missingReason = await reviewStudentApplication({
      userId: "student-user-1",
      decision: "REJECT",
      reviewNote: "  ",
    });
    expect(missingReason).toMatchObject({ success: false });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("applies the verified assignment and approval in the same transaction", async () => {
    let transactionCommitted = false;
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) => {
        const result = await callback(transaction);
        transactionCommitted = true;
        return result;
      }
    );
    emailQueue.processEmailNotificationSafely.mockImplementation(async () => {
      expect(transactionCommitted).toBe(true);
    });
    const result = await reviewStudentApplication(approvedAssignment);

    expect(result).toEqual({ success: true });
    expect(transaction.student.update).toHaveBeenCalledWith({
      where: { id: "student-1" },
      data: {
        classId: 12,
        admissionNumber: "FGCI/2026/0001",
        enrollmentYear: 2026,
      },
    });
    expect(transaction.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          applicationStatus: "APPROVED",
          isActive: true,
          reviewedById: "admin-1",
          reviewNote: "Verified documents.",
        }),
      })
    );
    expect(logActivity).toHaveBeenCalledWith(
      transaction,
      { id: "admin-1", role: "ADMIN" },
      expect.objectContaining({
        metadata: expect.objectContaining({
          requestedClassId: null,
          requestedGradeId: 3,
          verifiedClassId: 12,
          verifiedGradeId: 3,
        }),
      })
    );
    expect(notificationFactory.buildStudentDecisionEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "student-user-1",
        decision: "APPROVED",
        applicationReference: "STU-2026-000001",
        admissionNumber: "FGCI/2026/0001",
        gradeLevel: 3,
        classArm: "JSS3A",
      })
    );
    expect(notificationFactory.buildParentStudentApprovalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        studentUserId: "student-user-1",
        parentId: "parent-1",
        email: "guardian@example.test",
        parentName: "Fatima Guardian",
        applicationReference: "STU-2026-000001",
        admissionNumber: "FGCI/2026/0001",
        gradeLevel: 3,
        classArm: "JSS3A",
      })
    );
    expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(2);
    expect(
      emailQueue.processEmailNotificationSafely.mock.calls.map(([id]) => id)
    ).toEqual(["email-1", "email-1"]);
    expect(emailQueue.processEmailNotificationSafely).toHaveBeenCalledTimes(2);
  });

  it("approves when a linked parent has no email and skips only that parent notification", async () => {
    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      isActive: false,
      name: "Amina",
      email: "amina@example.test",
      student: {
        id: "student-1",
        applicationReference: "STU-2026-000001",
        admissionNumber: null,
        classId: null,
        gradeId: 3,
        surname: "Applicant",
        otherName: null,
        grade: { level: 3 },
        parents: [
          {
            id: "parent-1",
            surname: "Guardian",
            user: { email: null, name: "Fatima" },
          },
        ],
      },
    });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await reviewStudentApplication(approvedAssignment);

    expect(result).toEqual({ success: true });
    expect(notificationFactory.buildParentStudentApprovalEmail).toHaveBeenCalledWith(
      expect.objectContaining({ parentId: "parent-1", email: "" })
    );
    expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(2);
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });

  it("notifies every linked guardian, ignores browser-supplied recipients, and retains valid addresses", async () => {
    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      isActive: false,
      name: "Amina",
      email: "amina@example.test",
      student: {
        id: "student-1",
        applicationReference: "STU-2026-000001",
        admissionNumber: null,
        classId: null,
        gradeId: 3,
        surname: "Applicant",
        otherName: null,
        grade: { level: 3 },
        parents: [
          {
            id: "parent-1",
            surname: "Guardian One",
            user: { email: "one@example.test", name: "Fatima" },
          },
          {
            id: "parent-2",
            surname: "Guardian Two",
            user: { email: "malformed-address", name: "Musa" },
          },
          {
            id: "parent-3",
            surname: "Guardian Three",
            user: { email: "three@example.test", name: "Bola" },
          },
        ],
      },
    });

    const result = await reviewStudentApplication({
      ...approvedAssignment,
      parentEmail: "unlinked@example.test",
      linkedParentEmails: ["unlinked@example.test"],
    });

    expect(result).toEqual({ success: true });
    const recipients = notificationFactory.buildParentStudentApprovalEmail.mock.calls.map(
      ([input]) => ({ parentId: input.parentId, email: input.email })
    );
    expect(recipients).toEqual([
      { parentId: "parent-1", email: "one@example.test" },
      { parentId: "parent-2", email: "malformed-address" },
      { parentId: "parent-3", email: "three@example.test" },
    ]);
    expect(recipients.map(({ email }) => email)).not.toContain(
      "unlinked@example.test"
    );
    expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(4);
  });

  it("does not enqueue duplicate approval notifications when approval is retried", async () => {
    transaction.user.findFirst
      .mockResolvedValueOnce({
        id: "student-user-1",
        isActive: false,
        name: "Amina",
        email: "amina@example.test",
        student: {
          id: "student-1",
          applicationReference: "STU-2026-000001",
          admissionNumber: null,
          classId: null,
          gradeId: 3,
          surname: "Applicant",
          otherName: null,
          grade: { level: 3 },
          parents: [
            {
              id: "parent-1",
              surname: "Guardian",
              user: { email: "guardian@example.test", name: "Fatima" },
            },
          ],
        },
      })
      .mockResolvedValueOnce(null);

    const first = await reviewStudentApplication(approvedAssignment);
    const retry = await reviewStudentApplication(approvedAssignment);

    expect(first).toEqual({ success: true });
    expect(retry).toMatchObject({ success: false });
    expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(2);
  });

  it("serializes concurrent approval attempts so only one queues notifications", async () => {
    let allocatedNumber = 1;
    transaction.$queryRaw.mockImplementation(async (query: TemplateStringsArray) =>
      query.join("").includes("AdmissionNumberCounter")
        ? [{ assignedNumber: allocatedNumber++ }]
        : []
    );
    let applicationIsPending = true;
    let transactionTail = Promise.resolve();
    const pendingApplication = {
      id: "student-user-1",
      isActive: false,
      name: "Amina",
      email: "amina@example.test",
      student: {
        id: "student-1",
        applicationReference: "STU-2026-000001",
        admissionNumber: null,
        classId: null,
        gradeId: 3,
        surname: "Applicant",
        otherName: null,
        grade: { level: 3 },
        parents: [
          {
            id: "parent-1",
            surname: "Guardian",
            user: { email: "guardian@example.test", name: "Fatima" },
          },
        ],
      },
    };

    prisma.$transaction.mockImplementation(async (callback) => {
      const previous = transactionTail;
      let release!: () => void;
      transactionTail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await callback(transaction);
      } finally {
        release();
      }
    });
    transaction.user.findFirst.mockImplementation(async () =>
      applicationIsPending ? pendingApplication : null
    );
    transaction.user.updateMany.mockImplementation(async () => {
      applicationIsPending = false;
      return { count: 1 };
    });

    const results = await Promise.all([
      reviewStudentApplication(approvedAssignment),
      reviewStudentApplication(approvedAssignment),
    ]);

    expect(results.filter((result) => result.success)).toHaveLength(1);
    expect(allocatedNumber).toBe(2);
    expect(transaction.student.update).toHaveBeenCalledTimes(1);
    expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(2);
    expect(emailQueue.processEmailNotificationSafely).toHaveBeenCalledTimes(2);
  });

  it("does not commit approval or process mail when outbox insertion fails", async () => {
    let persistedStatus = "PENDING";
    let transactionStatus = persistedStatus;
    prisma.$transaction.mockImplementation(async (callback) => {
      transactionStatus = persistedStatus;
      try {
        const result = await callback(transaction);
        persistedStatus = transactionStatus;
        return result;
      } catch (error) {
        transactionStatus = persistedStatus;
        throw error;
      }
    });
    transaction.user.updateMany.mockImplementationOnce(async () => {
      transactionStatus = "APPROVED";
      return { count: 1 };
    });
    emailQueue.enqueueEmailNotification.mockRejectedValueOnce(
      new Error("outbox insert failed")
    );

    const result = await reviewStudentApplication(approvedAssignment);

    expect(result).toMatchObject({ success: false });
    expect(persistedStatus).toBe("PENDING");
    expect(transactionStatus).toBe("PENDING");
    expect(transaction.user.updateMany).toHaveBeenCalled();
    expect(emailQueue.processEmailNotificationSafely).not.toHaveBeenCalled();
  });

  it("queues a student rejection notification without forwarding the internal review note", async () => {
    const result = await reviewStudentApplication({
      userId: "student-user-1",
      decision: "REJECT",
      reviewNote: "Internal administrative note.",
    });

    expect(result).toEqual({ success: true });
    expect(notificationFactory.buildStudentDecisionEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: "REJECTED",
        userId: "student-user-1",
      })
    );
    expect(notificationFactory.buildStudentDecisionEmail.mock.calls[0][0]).not.toHaveProperty(
      "reviewNote"
    );
    expect(emailQueue.enqueueEmailNotification).toHaveBeenCalledTimes(1);
    expect(
      emailQueue.processEmailNotificationSafely.mock.calls.map(([id]) => id)
    ).toEqual(["email-1"]);
  });

  it("allows an orphan pending application to be rejected without creating a Student", async () => {
    transaction.user.findFirst.mockResolvedValueOnce({
      id: "student-user-1",
      student: null,
    });

    const result = await reviewStudentApplication({
      userId: "student-user-1",
      decision: "REJECT",
      reviewNote: "Incomplete application.",
    });

    expect(result).toEqual({ success: true });
    expect(transaction.student.update).not.toHaveBeenCalled();
    expect(transaction.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          applicationStatus: "REJECTED",
          isActive: false,
          reviewNote: "Incomplete application.",
        }),
      })
    );
  });
});
