"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

type GradeOption = {
  id: number;
  label: string;
};

export function StudentRegistrationConfirmation({
  applicationReference,
}: {
  applicationReference: string;
}) {
  return (
    <section
      role="status"
      className="space-y-1 rounded-md border border-blue-200 bg-blue-50 p-4 text-center text-sm text-blue-950"
    >
      <p>
        Application tracking reference:{" "}
        <strong>{applicationReference}</strong>
      </p>
      <p>
        Keep this reference to track your application. It is not confirmation
        of admission.
      </p>
    </section>
  );
}

const StudentRegistrationForm = ({ grades }: { grades: GradeOption[] }) => {
  const [message, setMessage] = useState<{
    text: string;
    isError: boolean;
    applicationReference?: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setIsSubmitting(true);
    const form = event.currentTarget;

    try {
      const formData = new FormData(form);
      const response = await fetch("/api/student-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(formData.entries())),
      });
      const result = (await response.json()) as {
        message?: string;
        error?: string;
        applicationReference?: string;
      };
      setMessage({
        text:
          result.message ??
          result.error ??
          "Registration could not be completed. Please review your details and try again.",
        isError: !response.ok,
        ...(response.ok && result.applicationReference
          ? { applicationReference: result.applicationReference }
          : {}),
      });
      if (response.ok) {
        form.reset();
      }
    } catch {
      setMessage({
        text: "Registration could not be completed. Please check your connection and try again.",
        isError: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-primary px-4 py-8">
      <form onSubmit={submit} className="flex w-full max-w-2xl flex-col gap-4 rounded-md bg-white p-8 shadow-2xl">
        <h1 className="text-center text-xl font-bold">Student registration</h1>
        <p className="text-center text-sm text-gray-600">
          Your application will remain private and pending until reviewed by the school.
        </p>
        {message && (
          <p
            role={message.isError ? "alert" : "status"}
            className={`text-center text-sm ${
              message.isError ? "text-red-700" : "text-blue-800"
            }`}
          >
            {message.text}
          </p>
        )}
        {message?.applicationReference && (
          <StudentRegistrationConfirmation
            applicationReference={message.applicationReference}
          />
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            First name
            <input name="firstName" required maxLength={80} autoComplete="given-name" className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Last name
            <input name="surname" required maxLength={80} autoComplete="family-name" className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Other name (optional)
            <input name="otherName" maxLength={80} className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Email
            <input name="email" type="email" required maxLength={254} autoComplete="email" className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Phone
            <input name="phone" type="tel" required maxLength={32} autoComplete="tel" className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Date of birth
            <input name="birthday" type="date" required className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Gender
            <select name="sex" required defaultValue="" className="rounded-md border p-2">
              <option value="" disabled>Select gender</option>
              <option value="FEMALE">Female</option>
              <option value="MALE">Male</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Grade level
            <select
              name="gradeId"
              required
              defaultValue=""
              disabled={grades.length === 0 || isSubmitting}
              aria-describedby={grades.length === 0 ? "grade-options-message" : "grade-allocation-help"}
              className="rounded-md border bg-white p-2 disabled:cursor-not-allowed disabled:bg-gray-100"
            >
              <option value="" disabled>Select grade level</option>
              {grades.map((grade) => (
                <option key={grade.id} value={grade.id}>
                  {grade.label}
                </option>
              ))}
            </select>
            {grades.length > 0 && (
              <span id="grade-allocation-help" className="text-xs text-gray-600">
                Select your intended grade level. An Admin will assign your class
                arm during application review.
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            Address
            <input name="address" required maxLength={250} autoComplete="street-address" className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Password
            <input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" className="rounded-md border p-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Confirm password
            <input name="confirmPassword" type="password" required minLength={12} maxLength={72} autoComplete="new-password" className="rounded-md border p-2" />
          </label>
        </div>

        <button type="submit" disabled={isSubmitting || grades.length === 0} className="rounded-md bg-blue-600 p-2 font-medium text-white disabled:opacity-50">
          {isSubmitting ? "Submitting..." : "Submit student application"}
        </button>
        {grades.length === 0 && (
          <p
            id="grade-options-message"
            role="status"
            className="text-sm text-amber-800"
          >
            Class levels are not currently available for registration. Please
            contact the school office to configure the active Grade records.
          </p>
        )}
        <p className="text-center text-sm">
          Already registered? <Link href="/sign-in" className="text-blue-700 underline">Sign in</Link>
        </p>
      </form>
    </main>
  );
};

export default StudentRegistrationForm;
