import { afterEach, describe, expect, it, vi } from "vitest";

const processQueue = vi.hoisted(() => vi.fn());

vi.mock("@/lib/email/emailQueueService", () => ({
  MAX_WORKER_BATCH_SIZE: 3,
  processPendingEmailNotifications: processQueue,
}));

import { NextRequest } from "next/server";
import { POST } from "./route";

describe("protected email worker endpoint", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("rejects public requests before processing queued notifications", async () => {
    vi.stubEnv("EMAIL_WORKER_SECRET", "worker-secret-that-is-long-enough-123");

    const response = await POST(
      new NextRequest("http://localhost/api/internal/email-worker", {
        method: "POST",
      })
    );

    expect(response.status).toBe(401);
    expect(processQueue).not.toHaveBeenCalled();
  });

  it("accepts a bearer worker secret and a bounded batch size", async () => {
    const secret = "worker-secret-that-is-long-enough-123";
    vi.stubEnv("EMAIL_WORKER_SECRET", secret);
    processQueue.mockResolvedValue({
      claimed: 1,
      accepted: 1,
      failedOrDeferred: 0,
    });

    const response = await POST(
      new NextRequest("http://localhost/api/internal/email-worker", {
        method: "POST",
        headers: {
          authorization: `Bearer ${secret}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ limit: 3 }),
      })
    );

    expect(response.status).toBe(200);
    expect(processQueue).toHaveBeenCalledWith(3);
    expect(await response.json()).toMatchObject({ accepted: 1 });
  });

  it("accepts Vercel's CRON_SECRET for scheduled worker requests", async () => {
    const secret = "vercel-cron-secret-that-is-long-enough-123";
    vi.stubEnv("EMAIL_WORKER_SECRET", "");
    vi.stubEnv("CRON_SECRET", secret);
    processQueue.mockResolvedValue({
      claimed: 1,
      accepted: 1,
      failedOrDeferred: 0,
    });

    const response = await POST(
      new NextRequest("http://localhost/api/internal/email-worker", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
      })
    );

    expect(response.status).toBe(200);
    expect(processQueue).toHaveBeenCalledWith(3);
  });

  it("uses the maximum supported batch when a scheduled POST has no body", async () => {
    const secret = "worker-secret-that-is-long-enough-123";
    vi.stubEnv("EMAIL_WORKER_SECRET", secret);
    processQueue.mockResolvedValue({
      claimed: 3,
      accepted: 3,
      failedOrDeferred: 0,
    });

    const response = await POST(
      new NextRequest("http://localhost/api/internal/email-worker", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
      })
    );

    expect(response.status).toBe(200);
    expect(processQueue).toHaveBeenCalledWith(3);
  });

  it("rejects a batch larger than the worker limit", async () => {
    const secret = "worker-secret-that-is-long-enough-123";
    vi.stubEnv("EMAIL_WORKER_SECRET", secret);

    const response = await POST(
      new NextRequest("http://localhost/api/internal/email-worker", {
        method: "POST",
        headers: {
          authorization: `Bearer ${secret}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ limit: 4 }),
      })
    );

    expect(response.status).toBe(400);
    expect(processQueue).not.toHaveBeenCalled();
  });
});
