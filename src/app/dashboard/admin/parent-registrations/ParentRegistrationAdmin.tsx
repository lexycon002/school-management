"use client";

import { FormEvent, useState, useTransition } from "react";
import {
  addTrustedGuardianContact,
  removeTrustedGuardianContact,
  reviewParentRegistration,
} from "@/lib/parentRegistrationAdminActions";

type RegistrationRecord = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  bloodType: string;
  status: string;
  verifiedAt: Date | null;
  createdAt: Date;
  student: {
    admissionNumber: string;
    user: { name: string | null };
  };
};

type TrustedContactRecord = {
  id: string;
  type: string;
  value: string;
  student: {
    admissionNumber: string;
    user: { name: string | null };
  };
};

const ParentRegistrationAdmin = ({
  registrations,
  contacts,
}: {
  registrations: RegistrationRecord[];
  contacts: TrustedContactRecord[];
}) => {
  const [contactMessage, setContactMessage] = useState("");
  const [reviewMessage, setReviewMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const saveTrustedContact = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const input = {
      admissionNumber: String(formData.get("admissionNumber") ?? ""),
      type: String(formData.get("type") ?? ""),
      value: String(formData.get("value") ?? ""),
    };

    startTransition(async () => {
      const result = await addTrustedGuardianContact(input);
      setContactMessage(
        result.success ? "Trusted contact saved." : result.error ?? "Unable to save contact."
      );
      if (result.success) {
        form.reset();
      }
    });
  };

  const review = (
    event: FormEvent<HTMLFormElement>,
    requestId: string,
    decision: "APPROVE" | "REJECT"
  ) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const reviewNote = String(formData.get("reviewNote") ?? "");
    if (decision === "REJECT" && !reviewNote.trim()) {
      setReviewMessage("Add a reason before rejecting a request.");
      return;
    }

    startTransition(async () => {
      const result = await reviewParentRegistration({
        requestId,
        decision,
        reviewNote,
      });
      setReviewMessage(
        result.success ? "Review completed." : result.error ?? "Unable to complete review."
      );
    });
  };

  return (
    <main className="m-4 flex-1 space-y-6 rounded-md bg-white p-4">
      <h1 className="text-xl font-semibold">Parent registrations</h1>

      <section className="rounded-md border p-4">
        <h2 className="mb-3 font-semibold">Add trusted guardian contact</h2>
        <p className="mb-4 text-sm text-gray-600">
          Only an exact match to a registered guardian email can receive an OTP.
          Phone contacts are recorded for administrator review; SMS delivery is not configured.
        </p>
        <form onSubmit={saveTrustedContact} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Student admission number
            <input
              name="admissionNumber"
              required
              className="rounded-md border p-2"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Contact type
            <select name="type" className="rounded-md border p-2">
              <option value="EMAIL">Email</option>
              <option value="PHONE">Phone</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Trusted contact
            <input name="value" required className="rounded-md border p-2" />
          </label>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-md bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
          >
            Add contact
          </button>
        </form>
        {contactMessage && <p className="mt-3 text-sm">{contactMessage}</p>}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Trusted contacts (latest 100)</h2>
        {contacts.length === 0 ? (
          <p className="text-sm text-gray-600">No trusted contacts are registered.</p>
        ) : (
          <ul className="space-y-2">
            {contacts.map((contact) => (
              <li key={contact.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-sm">
                <span>
                  {contact.type}: {contact.value} — {contact.student.user.name ?? "Student"} ({contact.student.admissionNumber})
                </span>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    if (!window.confirm("Remove this trusted contact?")) return;
                    startTransition(async () => {
                      const result = await removeTrustedGuardianContact(contact.id);
                      setContactMessage(
                        result.success ? "Trusted contact removed." : result.error ?? "Unable to remove contact."
                      );
                    });
                  }}
                  className="rounded-md bg-red-700 px-3 py-1 text-white disabled:opacity-50"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Requests awaiting review</h2>
        {registrations.length === 0 ? (
          <p className="text-sm text-gray-600">There are no requests to review.</p>
        ) : (
          <div className="space-y-4">
            {registrations.map((registration) => (
              <article key={registration.id} className="rounded-md border p-4">
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <p><strong>Applicant:</strong> {registration.fullName}</p>
                  <p><strong>Email:</strong> {registration.email}</p>
                  <p><strong>Phone:</strong> {registration.phone}</p>
                  <p><strong>Student:</strong> {registration.student.user.name ?? "Student"} ({registration.student.admissionNumber})</p>
                  <p><strong>Address:</strong> {registration.address}</p>
                  <p><strong>Blood type:</strong> {registration.bloodType}</p>
                  <p><strong>Contact verified:</strong> {registration.verifiedAt ? "Yes" : "No"}</p>
                  <p><strong>Submitted:</strong> {registration.createdAt.toLocaleString()}</p>
                </div>
                <form
                  onSubmit={(event) => review(event, registration.id, "APPROVE")}
                  className="mt-4 flex flex-wrap items-end gap-3"
                >
                  <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
                    Review note
                    <input name="reviewNote" maxLength={500} className="rounded-md border p-2" />
                  </label>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="rounded-md bg-green-700 px-4 py-2 text-white disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={(event) => {
                      const form = event.currentTarget.form;
                      if (!form) return;
                      const reviewNote = String(new FormData(form).get("reviewNote") ?? "");
                      if (!reviewNote.trim()) {
                        setReviewMessage("Add a reason before rejecting a request.");
                        return;
                      }
                      startTransition(async () => {
                        const result = await reviewParentRegistration({
                          requestId: registration.id,
                          decision: "REJECT",
                          reviewNote,
                        });
                        setReviewMessage(
                          result.success ? "Request rejected." : result.error ?? "Unable to reject request."
                        );
                      });
                    }}
                    className="rounded-md bg-red-700 px-4 py-2 text-white disabled:opacity-50"
                  >
                    Reject
                  </button>
                </form>
              </article>
            ))}
          </div>
        )}
        {reviewMessage && <p className="mt-3 text-sm">{reviewMessage}</p>}
      </section>
    </main>
  );
};

export default ParentRegistrationAdmin;
