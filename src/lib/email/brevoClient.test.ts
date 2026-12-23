import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendTransactionalEmail } from "./brevoClient";

const fetchMock = vi.fn();

const requiredEnvironment = {
  BREVO_API_KEY: "test-api-key-not-real",
  EMAIL_FROM: "admissions@example.test",
  EMAIL_FROM_NAME: "Federal Government College, Ijanikin",
  EMAIL_REPLY_TO: "reply@example.test",
  SCHOOL_EMAIL: "school@example.test",
  SCHOOL_NAME: "Federal Government College, Ijanikin",
};

describe("Brevo transactional email client", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    for (const [key, value] of Object.entries(requiredEnvironment)) {
      vi.stubEnv(key, value);
    }
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the transactional API and returns Brevo's accepted message ID", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ messageId: "<brevo-message-id>" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      })
    );

    const messageId = await sendTransactionalEmail(
      { email: "student@example.test", name: "Student" },
      {
        subject: "Application received",
        htmlContent: "<p>Received</p>",
        textContent: "Received",
      }
    );

    expect(messageId).toBe("<brevo-message-id>");
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(options.headers).toMatchObject({
      "api-key": requiredEnvironment.BREVO_API_KEY,
    });
    expect(JSON.parse(options.body)).toMatchObject({
      sender: {
        email: requiredEnvironment.EMAIL_FROM,
        name: requiredEnvironment.EMAIL_FROM_NAME,
      },
      replyTo: { email: requiredEnvironment.EMAIL_REPLY_TO },
      to: [{ email: "student@example.test", name: "Student" }],
    });
  });

  it("fails safely when the API key is missing without making a request", async () => {
    vi.stubEnv("BREVO_API_KEY", "");

    await expect(
      sendTransactionalEmail(
        { email: "student@example.test" },
        { subject: "Test", htmlContent: "<p>Test</p>", textContent: "Test" }
      )
    ).rejects.toThrow("Brevo API key is not configured.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid sender address before calling Brevo", async () => {
    vi.stubEnv("EMAIL_FROM", "not-an-email");

    await expect(
      sendTransactionalEmail(
        { email: "student@example.test" },
        { subject: "Test", htmlContent: "<p>Test</p>", textContent: "Test" }
      )
    ).rejects.toThrow("The configured sender email address is invalid.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("classifies provider failures without exposing provider response content", async () => {
    fetchMock.mockResolvedValue(
      new Response("sensitive provider response", { status: 503 })
    );

    const result = sendTransactionalEmail(
      { email: "student@example.test" },
      { subject: "Test", htmlContent: "<p>Test</p>", textContent: "Test" }
    );

    await expect(result).rejects.toMatchObject({
      retryable: false,
      manualRetryable: true,
      message: expect.stringContaining("provider acceptance is unknown"),
    });
    expect(fetchMock.mock.calls[0][1].body).not.toContain(
      "sensitive provider response"
    );
  });

  it("routes an ambiguous network timeout to manual review without automatic retry", async () => {
    fetchMock.mockRejectedValueOnce(
      Object.assign(new Error("request timed out"), { name: "AbortError" })
    );

    await expect(
      sendTransactionalEmail(
        { email: "student@example.test" },
        { subject: "Test", htmlContent: "<p>Test</p>", textContent: "Test" }
      )
    ).rejects.toMatchObject({
      retryable: false,
      manualRetryable: true,
      message: expect.stringContaining("outcome is unknown"),
    });
  });

  it("keeps automatic retry for a connection failure known to precede submission", async () => {
    fetchMock.mockRejectedValueOnce(
      Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error("connection refused"), {
          code: "ECONNREFUSED",
        }),
      })
    );

    await expect(
      sendTransactionalEmail(
        { email: "student@example.test" },
        { subject: "Test", htmlContent: "<p>Test</p>", textContent: "Test" }
      )
    ).rejects.toMatchObject({
      retryable: true,
      manualRetryable: true,
      message: expect.stringContaining("before the request was submitted"),
    });
  });

  it("keeps automatic retry for a transient response that explicitly rejects the request", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 429 }));

    await expect(
      sendTransactionalEmail(
        { email: "student@example.test" },
        { subject: "Test", htmlContent: "<p>Test</p>", textContent: "Test" }
      )
    ).rejects.toMatchObject({
      retryable: true,
      manualRetryable: true,
      message: "Brevo rejected the email request (HTTP 429).",
    });
  });

  it("treats permanent request failures as non-retryable", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 400 }));

    await expect(
      sendTransactionalEmail(
        { email: "student@example.test" },
        { subject: "Test", htmlContent: "<p>Test</p>", textContent: "Test" }
      )
    ).rejects.toMatchObject({
      retryable: false,
      manualRetryable: false,
    });
  });
});
