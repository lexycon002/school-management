"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

const TeacherRegistrationForm = () => {
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);
    const form = event.currentTarget;

    try {
      const response = await fetch("/api/teacher-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      setMessage(result.message ?? result.error ?? "Registration could not be completed.");
      if (response.ok) {
        form.reset();
      }
    } catch {
      setMessage("Registration could not be completed. Please try again later.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-primary px-4 py-8">
      <form onSubmit={submit} className="flex w-full max-w-lg flex-col gap-4 rounded-md bg-white p-8 shadow-2xl">
        <h1 className="text-center text-xl font-bold">Teacher registration</h1>
        <p className="text-center text-sm text-gray-600">
          Teacher accounts require school approval. Class and subject assignments are managed by an administrator.
        </p>
        {message && <p role="status" className="text-center text-sm text-blue-800">{message}</p>}
        <label className="flex flex-col gap-1 text-sm">
          Full name
          <input name="fullName" required minLength={3} maxLength={160} autoComplete="name" className="rounded-md border p-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input name="email" type="email" required maxLength={254} autoComplete="email" className="rounded-md border p-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Phone (optional)
          <input name="phone" type="tel" maxLength={32} autoComplete="tel" className="rounded-md border p-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" className="rounded-md border p-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Confirm password
          <input name="confirmPassword" type="password" required minLength={12} maxLength={72} autoComplete="new-password" className="rounded-md border p-2" />
        </label>
        <button type="submit" disabled={isSubmitting} className="rounded-md bg-blue-600 p-2 font-medium text-white disabled:opacity-50">
          {isSubmitting ? "Submitting..." : "Submit teacher application"}
        </button>
        <p className="text-center text-sm">
          Already registered? <Link href="/sign-in" className="text-blue-700 underline">Sign in</Link>
        </p>
      </form>
    </main>
  );
};

export default TeacherRegistrationForm;
