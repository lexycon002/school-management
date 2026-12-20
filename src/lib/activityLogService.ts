import {
  ActivityCategory,
  ActivityOutcome,
  ApplicationStatus,
  Prisma,
  UserRole,
} from "@prisma/client";

export type ActivityActor = {
  id: string;
  role: UserRole;
};

export type ActivityLogInput = {
  action: string;
  category: ActivityCategory;
  description: string;
  entityType?: string;
  entityId?: string;
  metadata?: Prisma.InputJsonObject;
};

const sensitiveMetadataKey =
  /(password|token|otp|secret|email|phone|address|birthday|admission|review.?note|student.?name|parent.?name)/i;

function assertSafeMetadata(metadata: Prisma.InputJsonObject | undefined): void {
  if (!metadata) {
    return;
  }

  for (const [key, value] of Object.entries(metadata)) {
    if (sensitiveMetadataKey.test(key)) {
      throw new Error(`Sensitive activity metadata key is not allowed: ${key}`);
    }
    if (
      value !== null &&
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    ) {
      throw new Error("Activity metadata must contain only scalar values.");
    }
  }
}

export async function writeActivityLog(
  transaction: Prisma.TransactionClient,
  actor: ActivityActor,
  input: ActivityLogInput
): Promise<void> {
  assertSafeMetadata(input.metadata);

  const identity = await transaction.user.findUnique({
    where: { id: actor.id },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      applicationStatus: true,
    },
  });

  if (
    !identity ||
    !identity.isActive ||
    identity.applicationStatus !== ApplicationStatus.APPROVED ||
    identity.role !== actor.role
  ) {
    throw new Error("The authenticated activity actor is no longer active.");
  }

  await transaction.activityLog.create({
    data: {
      actorId: identity.id,
      actorName: identity.name?.trim() || `${identity.role.toLowerCase()} account`,
      actorRole: identity.role,
      action: input.action,
      category: input.category,
      outcome: ActivityOutcome.SUCCESS,
      description: input.description,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata,
    },
  });
}

export async function runAuditedOperation<T>(
  transaction: Prisma.TransactionClient,
  actor: ActivityActor,
  operation: () => Promise<T>,
  eventForResult: (result: T) => ActivityLogInput
): Promise<T> {
  const result = await operation();
  await writeActivityLog(transaction, actor, eventForResult(result));
  return result;
}
