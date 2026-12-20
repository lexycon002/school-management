import "dotenv/config";
import bcrypt from "bcryptjs";
import {
  ApplicationStatus,
  Prisma,
  PrismaClient,
  UserRole,
} from "@prisma/client";
import { z } from "zod";

const prisma = new PrismaClient();

const configurationSchema = z.object({
  username: z.string().trim().min(3).max(64),
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  name: z.string().trim().min(1).max(100),
  password: z
    .string()
    .min(16)
    .refine((password) => Buffer.byteLength(password, "utf8") <= 72),
});

const configurationVariableNames = {
  username: "INITIAL_ADMIN_USERNAME",
  email: "INITIAL_ADMIN_EMAIL",
  name: "INITIAL_ADMIN_NAME",
  password: "INITIAL_ADMIN_PASSWORD",
} as const;

class ProvisioningError extends Error {}

async function provisionInitialAdmin() {
  const parsed = configurationSchema.safeParse({
    username: process.env.INITIAL_ADMIN_USERNAME,
    email: process.env.INITIAL_ADMIN_EMAIL,
    name: process.env.INITIAL_ADMIN_NAME,
    password: process.env.INITIAL_ADMIN_PASSWORD,
  });

  if (!parsed.success) {
    const invalidFields = new Set(
      parsed.error.issues
        .map((issue) => issue.path[0])
        .filter((field): field is keyof typeof configurationVariableNames =>
          typeof field === "string" && field in configurationVariableNames
        )
    );
    const variableNames = [...invalidFields]
      .map((field) => configurationVariableNames[field])
      .join(", ");
    throw new ProvisioningError(
      `Missing or invalid provisioning configuration: ${variableNames}.`
    );
  }

  const { username, email, name, password } = parsed.data;
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.$transaction(
    async (transaction) => {
      // Serialize concurrent runs of this one-time provisioning script.
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(411721, 1)`;
      const [adminRoleCount, adminRecordCount] = await Promise.all([
        transaction.user.count({ where: { role: UserRole.ADMIN } }),
        transaction.admin.count(),
      ]);

      if (adminRoleCount > 0 || adminRecordCount > 0) {
        throw new ProvisioningError(
          "An Admin account already exists; no changes were made."
        );
      }

      const existingUsername = await transaction.user.findUnique({
        where: { username },
        select: { id: true },
      });
      if (existingUsername) {
        throw new ProvisioningError(
          "The configured Admin username is already in use; no changes were made."
        );
      }

      const existingEmail = await transaction.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      });
      if (existingEmail) {
        throw new ProvisioningError(
          "The configured Admin email is already in use; no changes were made."
        );
      }

      await transaction.user.create({
        data: {
          username,
          email,
          name,
          password: passwordHash,
          role: UserRole.ADMIN,
          isActive: true,
          applicationStatus: ApplicationStatus.APPROVED,
          admin: { create: {} },
        },
        select: { id: true },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}

async function main() {
  try {
    await provisionInitialAdmin();
    console.info(
      "Initial Admin provisioned. Sign in with the configured username and password."
    );
  } catch (error) {
    process.exitCode = 1;

    if (error instanceof ProvisioningError) {
      console.error(error.message);
    } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        console.error(
          "Provisioning stopped because a unique username or email is already in use."
        );
      } else if (error.code === "P2034") {
        console.error(
          "Provisioning encountered a transaction conflict; verify no Admin exists, then retry manually."
        );
      } else {
        console.error(
          `Provisioning failed with Prisma error ${error.code}; no credentials or connection details were logged.`
        );
      }
    } else {
      console.error(
        "Provisioning failed; no credentials, password hashes, or connection details were logged."
      );
    }
  } finally {
    try {
      await prisma.$disconnect();
    } catch {
      console.error("Could not close the Prisma connection cleanly.");
      process.exitCode = 1;
    }
  }
}

void main();
