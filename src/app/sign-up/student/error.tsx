"use client";

import { useEffect } from "react";

export default function StudentRegistrationError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Student registration page could not be loaded", {
      errorName: error.name,
      digest: error.digest,
    });
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-primary px-4 py-8">
      <div
        role="alert"
        className="w-full max-w-lg space-y-4 rounded-md bg-white p-8 text-center shadow"
      >
        <h1 className="text-xl font-bold">Registration is temporarily unavailable</h1>
        <p className="text-sm text-gray-700">
          We could not load the active class levels. Please try again or contact
          the school office if the problem continues.
        </p>
        <button
          type="button"
          onClick={reset}
          className="rounded-md bg-blue-600 px-4 py-2 font-medium text-white"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
