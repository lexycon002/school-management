import { ParentRegistrationRequest, Prisma } from "@prisma/client";

type RegistrationTransaction = Prisma.TransactionClient;

function splitFullName(fullName: string): { name: string; surname: string } {
  const parts = fullName.trim().split(/\s+/);
  const surname = parts.pop() ?? fullName.trim();
  return { name: parts.join(" "), surname };
}

export async function approveParentRegistration(
  transaction: RegistrationTransaction,
  request: ParentRegistrationRequest,
  reviewerId: string | null,
  reviewNote: string | null
): Promise<void> {
  await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Student" WHERE "id" = ${request.studentId} FOR UPDATE
  `;

  if (!request.passwordHash) {
    throw new Error("Registration request has no usable credential");
  }

  const matchingUsers = await transaction.user.findMany({
    where: {
      OR: [
        { email: { equals: request.email, mode: "insensitive" } },
        { username: { equals: request.email, mode: "insensitive" } },
      ],
    },
    include: { parent: true },
    take: 2,
  });

  if (matchingUsers.length > 1) {
    throw new Error("Registration conflicts with multiple accounts");
  }

  let user = matchingUsers[0];
  if (user && (user.role !== "PARENT" || !user.isActive)) {
    throw new Error("Registration conflicts with an existing account");
  }

  const parentByPhone = await transaction.parent.findUnique({
    where: { phone: request.phone },
    include: { user: { include: { parent: true } } },
  });

  if (parentByPhone && user && parentByPhone.userId !== user.id) {
    throw new Error("Registration phone is already linked to another account");
  }
  if (!user && parentByPhone) {
    user = parentByPhone.user;
    if (user.role !== "PARENT" || !user.isActive) {
      throw new Error("Registration conflicts with an existing account");
    }
  }

  if (!user) {
    const { name, surname } = splitFullName(request.fullName);
    user = await transaction.user.create({
      data: {
        username: request.email,
        email: request.email,
        password: request.passwordHash,
        name,
        role: "PARENT",
        isActive: true,
        parent: {
          create: {
            surname,
            phone: request.phone,
            address: request.address,
            bloodType: request.bloodType,
          },
        },
      },
      include: { parent: true },
    });
  } else if (!user.parent) {
    const { surname } = splitFullName(request.fullName);
    await transaction.parent.create({
      data: {
        userId: user.id,
        surname,
        phone: request.phone,
        address: request.address,
        bloodType: request.bloodType,
      },
    });
    user = await transaction.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { parent: true },
    });
  }

  const parentId = user.parent?.id ?? parentByPhone?.id;
  if (!parentId) {
    throw new Error("Parent profile could not be resolved");
  }

  const existingLink = await transaction.student.findFirst({
    where: {
      id: request.studentId,
      parents: { some: { id: parentId } },
    },
    select: { id: true },
  });
  if (!existingLink) {
    await transaction.student.update({
      where: { id: request.studentId },
      data: { parents: { connect: { id: parentId } } },
    });
  }

  await transaction.parentRegistrationRequest.update({
    where: { id: request.id },
    data: {
      status: "APPROVED",
      passwordHash: null,
      otpHash: null,
      otpExpiresAt: null,
      reviewedById: reviewerId,
      reviewedAt: reviewerId ? new Date() : null,
      reviewNote,
      approvedAt: new Date(),
      parentId,
    },
  });
}
