import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, UserRole } from "@prisma/client";

const { prisma, requireActiveAccount, transaction } = vi.hoisted(() => {
  const transaction = {
    user: {
      findUnique: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
  };

  return {
    prisma: { $transaction: vi.fn() },
    requireActiveAccount: vi.fn(),
    transaction,
  };
});

vi.mock("@/lib/prisma", () => ({ default: prisma }));
vi.mock("@/lib/authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requireActiveAccount,
}));

import { NextRequest } from "next/server";
import { POST } from "./route";

function roleUpdateRequest(id: string, role: UserRole) {
  return new NextRequest("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, role }),
  });
}

function serializationConflict() {
  return new Prisma.PrismaClientKnownRequestError("Serialization conflict", {
    code: "P2034",
    clientVersion: Prisma.prismaVersion.client,
  });
}

describe("role update API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActiveAccount.mockResolvedValue({ id: "actor", role: UserRole.ADMIN });
    transaction.user.findUnique.mockResolvedValue({
      id: "target",
      role: UserRole.TEACHER,
    });
    transaction.user.count.mockResolvedValue(2);
    transaction.user.update.mockResolvedValue({ id: "target" });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction)
    );
  });

  it("runs role changes in a serializable transaction", async () => {
    transaction.user.findUnique.mockResolvedValue({
      id: "target",
      role: UserRole.ADMIN,
    });

    const response = await POST(roleUpdateRequest("target", UserRole.TEACHER));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: "Role updated successfully",
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
  });

  it("does not demote the last active administrator", async () => {
    transaction.user.findUnique.mockResolvedValue({
      id: "target",
      role: UserRole.ADMIN,
    });
    transaction.user.count.mockResolvedValue(1);

    const response = await POST(roleUpdateRequest("target", UserRole.TEACHER));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "The last active administrator cannot be removed.",
    });
    expect(transaction.user.update).not.toHaveBeenCalled();
  });

  it("retries a serialization conflict so concurrent demotions leave one active administrator", async () => {
    const users = new Map<string, UserRole>([
      ["admin-1", UserRole.ADMIN],
      ["admin-2", UserRole.ADMIN],
    ]);
    const initialTransactions: Array<{
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      result: unknown;
      pendingUpdate: { id?: string; role?: UserRole };
    }> = [];
    let activeAdministrators = 2;
    let attempts = 0;
    let committedUpdates = 0;

    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) => {
        const attempt = attempts++;
        const countSnapshot = attempt < 2 ? 2 : activeAdministrators;
        const pendingUpdate: { id?: string; role?: UserRole } = {};
        const tx = {
          user: {
            findUnique: vi.fn(
              async ({ where }: { where: { id: string } }) => {
                const role = users.get(where.id);
                return role ? { id: where.id, role } : null;
              }
            ),
            count: vi.fn(async () => countSnapshot),
            update: vi.fn(
              async ({
                where,
                data,
              }: {
                where: { id: string };
                data: { role: UserRole };
              }) => {
                pendingUpdate.id = where.id;
                pendingUpdate.role = data.role;
                return { id: where.id, role: data.role };
              }
            ),
          },
        };
        const result = await callback(tx);

        if (attempt >= 2) {
          if (pendingUpdate.id && pendingUpdate.role) {
            users.set(pendingUpdate.id, pendingUpdate.role);
            committedUpdates += 1;
          }
          return result;
        }

        return new Promise<unknown>((resolve, reject) => {
          initialTransactions.push({ resolve, reject, result, pendingUpdate });

          if (initialTransactions.length === 2) {
            const winner = initialTransactions[0];
            if (winner.pendingUpdate.id && winner.pendingUpdate.role) {
              users.set(winner.pendingUpdate.id, winner.pendingUpdate.role);
              activeAdministrators -= 1;
              committedUpdates += 1;
            }
            winner.resolve(winner.result);
            initialTransactions[1].reject(serializationConflict());
          }
        });
      }
    );

    const [firstResponse, secondResponse] = await Promise.all([
      POST(roleUpdateRequest("admin-1", UserRole.TEACHER)),
      POST(roleUpdateRequest("admin-2", UserRole.PARENT)),
    ]);
    const statuses = [firstResponse.status, secondResponse.status].sort();

    expect(statuses).toEqual([200, 409]);
    expect(attempts).toBe(3);
    expect(committedUpdates).toBe(1);
    expect([...users.values()].filter((role) => role === UserRole.ADMIN)).toHaveLength(1);
  });
});
