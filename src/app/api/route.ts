import prisma from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { z } from "zod";
import { AccessDeniedError, requireActiveAccount } from "@/lib/authorization";

const roleUpdateSchema = z.object({
  id: z.string().min(1).max(64),
  role: z.enum(["ADMIN", "TEACHER", "STUDENT", "PARENT"]),
});

const maxSerializationRetries = 2;

type RoleUpdateOutcome =
  | "not-found"
  | "admin-provisioning-required"
  | "last-active-admin"
  | "updated";

async function updateUserRole(
  actorId: string,
  targetId: string,
  role: UserRole
): Promise<RoleUpdateOutcome> {
  let retries = 0;

  while (true) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const target = await transaction.user.findUnique({
            where: { id: targetId },
            select: { id: true, role: true },
          });

          if (!target) {
            return "not-found";
          }

          if (role === UserRole.ADMIN && target.role !== UserRole.ADMIN) {
            return "admin-provisioning-required";
          }

          if (target.role === UserRole.ADMIN && role !== UserRole.ADMIN) {
            const activeAdministrators = await transaction.user.count({
              where: { role: UserRole.ADMIN, isActive: true },
            });

            if (activeAdministrators <= 1 || actorId === target.id) {
              return "last-active-admin";
            }
          }

          await transaction.user.update({
            where: { id: target.id },
            data: { role },
          });

          return "updated";
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2034" ||
        retries >= maxSerializationRetries
      ) {
        throw error;
      }

      retries += 1;
    }
  }
}

export async function POST(req: NextRequest) {
  let actor;
  try {
    actor = await requireActiveAccount([UserRole.ADMIN]);
  } catch (error) {
    if (error instanceof AccessDeniedError) {
      return NextResponse.json({ error: "Not authorized." }, { status: error.status });
    }
    throw error;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = roleUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role update." }, { status: 400 });
  }

  const outcome = await updateUserRole(
    actor.id,
    parsed.data.id,
    parsed.data.role
  );

  switch (outcome) {
    case "not-found":
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    case "admin-provisioning-required":
      return NextResponse.json(
        { error: "Administrator accounts must use the secure provisioning process." },
        { status: 403 }
      );
    case "last-active-admin":
      return NextResponse.json(
        { error: "The last active administrator cannot be removed." },
        { status: 409 }
      );
    case "updated":
      return NextResponse.json({ message: "Role updated successfully" });
  }
}
