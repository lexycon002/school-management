import { afterEach, describe, expect, it, vi } from "vitest";

const prisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  parentRegistrationRateLimit: { deleteMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ default: prisma }));
vi.mock("@/lib/authorization", () => ({
  requireActiveAccount: vi.fn(),
}));

import { enforceRateLimit } from "./parentRegistrationSecurity";

describe("registration rate-limit configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("fails closed before database work when the registration secret is absent", async () => {
    vi.stubEnv("PARENT_REGISTRATION_SECRET", "");

    await expect(
      enforceRateLimit("student-register:ip:test", 8, 60_000)
    ).rejects.toThrow(
      "PARENT_REGISTRATION_SECRET must contain at least 32 characters"
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.parentRegistrationRateLimit.deleteMany).not.toHaveBeenCalled();
  });
});
