"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

const ParentRegistrationVerification = ({ requestId }: { requestId: string }) => {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/parent-registration/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, code }),
      });
      const result = (await response.json()) as {
        outcome?: string;
        error?: string;
      };

      if (!response.ok) {
        setError(result.error ?? "The code could not be checked. Try again later.");
      } else if (result.outcome === "approved") {
        window.location.assign("/sign-up/success");
      } else {
        window.location.assign("/sign-up/pending");
      }
    } catch {
      setError("The code could not be checked. Try again later.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-primary px-4">
      <form onSubmit={verify} className="flex w-full max-w-sm flex-col gap-4 rounded-md bg-white p-8 shadow-2xl">
        <h1 className="text-center text-xl font-bold">Verify registration</h1>
        <p className="text-sm text-gray-600">
          If the submitted contact matched an existing guardian record, enter
          the six-digit code sent to that trusted email. Do not share the code.
        </p>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <label className="flex flex-col gap-1 text-sm">
          Verification code
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            className="rounded-md border p-2 text-center tracking-[0.4em]"
          />
        </label>
        <button
          type="submit"
          disabled={loading || requestId.length === 0 || code.length !== 6}
          className="rounded-md bg-blue-600 p-2 font-medium text-white disabled:opacity-50"
        >
          {loading ? "Checking..." : "Verify"}
        </button>
        <p className="text-sm text-gray-600">
          If you were not sent a code, your request may require administrator
          review. <Link href="/sign-up/pending" className="text-blue-700 underline">Continue</Link>
        </p>
      </form>
    </main>
  );
};

export default ParentRegistrationVerification;
