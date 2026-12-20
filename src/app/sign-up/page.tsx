"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

const bloodTypes = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const SignUpPage = () => {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = event.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch("/api/parent-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(formData.entries())),
      });
      const result = (await response.json()) as {
        requestId?: string;
        error?: string;
      };

      if (!response.ok || !result.requestId) {
        setError(result.error ?? "Registration could not be submitted. Please try again.");
        return;
      }

      window.location.assign(
        `/sign-up/verify?requestId=${encodeURIComponent(result.requestId)}`
      );
    } catch {
      setError("Registration could not be submitted. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-primary px-4 py-8">
      <form
        onSubmit={submit}
        className="flex w-full max-w-lg flex-col gap-4 rounded-md bg-white p-8 shadow-2xl"
      >
        <h1 className="text-center text-xl font-bold">Parent registration</h1>
        <p className="text-center text-sm text-gray-600">
          Provide your details and the student admission number. Student details
          are not shown during registration.
        </p>

        {error && <p role="alert" className="text-center text-sm text-red-600">{error}</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            Full name
            <input name="fullName" autoComplete="name" required minLength={3} maxLength={120} className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Student admission number
            <input name="admissionNumber" required maxLength={64} className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Email
            <input name="email" type="email" autoComplete="email" required maxLength={254} className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Phone
            <input name="phone" type="tel" autoComplete="tel" required maxLength={32} className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            Address
            <input name="address" autoComplete="street-address" required maxLength={250} className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Blood type
            <select name="bloodType" required defaultValue="" className="rounded-md border p-2">
              <option value="" disabled>Select blood type</option>
              {bloodTypes.map((bloodType) => (
                <option key={bloodType} value={bloodType}>{bloodType}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Password
            <input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} className="rounded-md border p-2" />
          </label>
        </div>

        <p className="text-xs text-gray-600">
          If an existing guardian email matches the school&apos;s records, a
          one-time code will be sent there. Other requests require school review.
        </p>
        <button
          type="submit"
          disabled={loading}
          className="rounded-md bg-blue-600 p-2 font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Submitting..." : "Submit registration"}
        </button>
        <p className="text-center text-sm">
          Already registered? <Link href="/sign-in" className="text-blue-700 underline">Sign in</Link>
        </p>
        <p className="text-center text-sm text-gray-600">
          Register as a{" "}
          <Link href="/sign-up/student" className="text-blue-700 underline">student</Link>
          {" "}or{" "}
          <Link href="/sign-up/teacher" className="text-blue-700 underline">teacher</Link>.
        </p>
      </form>
    </main>
  );
};

export default SignUpPage;
