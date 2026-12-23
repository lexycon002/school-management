import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  MAX_WORKER_BATCH_SIZE,
  processPendingEmailNotifications,
} from "@/lib/email/emailQueueService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

function isAuthorized(request: NextRequest): boolean {
  const expectedSecrets = [
    process.env.EMAIL_WORKER_SECRET,
    process.env.CRON_SECRET,
  ].filter(
    (secret): secret is string => Boolean(secret && secret.length >= 32)
  );
  const authorization = request.headers.get("authorization");
  if (expectedSecrets.length === 0 || !authorization) {
    return false;
  }

  const providedSecret = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  const provided = Buffer.from(providedSecret);
  let matches = false;
  for (const secret of expectedSecrets) {
    const expected = Buffer.from(secret);
    if (
      expected.length === provided.length &&
      timingSafeEqual(expected, provided)
    ) {
      matches = true;
    }
  }
  return matches;
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let limit = MAX_WORKER_BATCH_SIZE;
  try {
    const text = await request.text();
    if (text.length > 1_024) {
      return NextResponse.json({ error: "Worker request is too large." }, { status: 413 });
    }
    if (text) {
      const body: unknown = JSON.parse(text);
      if (
        typeof body !== "object" ||
        body === null ||
        Array.isArray(body) ||
        ("limit" in body &&
          (typeof body.limit !== "number" ||
            !Number.isInteger(body.limit) ||
            body.limit < 1 ||
          body.limit > MAX_WORKER_BATCH_SIZE))
      ) {
        return NextResponse.json({ error: "Worker request is invalid." }, { status: 400 });
      }
      if ("limit" in body && typeof body.limit === "number") {
        limit = body.limit;
      }
    }
  } catch {
    return NextResponse.json({ error: "Worker request is invalid." }, { status: 400 });
  }

  try {
    const result = await processPendingEmailNotifications(limit);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Email worker run failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Email processing is temporarily unavailable." },
      { status: 503 }
    );
  }
}
