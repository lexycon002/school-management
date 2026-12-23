"use client";

import { FormEvent, useState, useTransition, type ReactNode } from "react";
import ConfirmationDialog from "@/components/ConfirmationDialog";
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
    admissionNumber: string | null;
    user: { name: string | null };
  };
};

type TrustedContactRecord = {
  id: string;
  type: string;
  value: string;
  student: {
    admissionNumber: string | null;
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
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: ReactNode;
    confirmLabel: string;
    confirmVariant: "primary" | "danger";
    action: () => Promise<boolean>;
  } | null>(null);

  const runConfirmedAction = (
    action: () => Promise<{ success: boolean; error?: string }>,
    setResultMessage: (message: string) => void,
    successMessage: string,
    failureMessage: string
  ) =>
    new Promise<boolean>((resolve) => {
      startTransition(async () => {
        try {
          const result = await action();
          setResultMessage(
            result.success ? successMessage : result.error ?? failureMessage
          );
          resolve(result.success);
        } catch {
          setResultMessage(failureMessage);
          resolve(false);
        }
      });
    });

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

  const requestReview = (
    registration: RegistrationRecord,
    decision: "APPROVE" | "REJECT",
    reviewNote: string
  ) => {
    if (decision === "REJECT" && !reviewNote.trim()) {
      setReviewMessage("Add a reason before rejecting a request.");
      return;
    }

    setConfirmation({
      title: `${decision === "APPROVE" ? "Approve" : "Reject"} ${registration.fullName}'s parent registration?`,
      description: (
        <>
          <p>
            {decision === "APPROVE"
              ? "Approval will verify this parent registration and its linked student relationship."
              : "This parent registration will be rejected and will not be verified."}
          </p>
          <p><strong>Student:</strong> {registration.student.user.name ?? "Student"}</p>
          {decision === "REJECT" && <p><strong>Reason:</strong> {reviewNote.trim()}</p>}
        </>
      ),
      confirmLabel: decision === "APPROVE" ? "Approve registration" : "Reject registration",
      confirmVariant: decision === "APPROVE" ? "primary" : "danger",
      action: () =>
        runConfirmedAction(
          () =>
            reviewParentRegistration({
              requestId: registration.id,
              decision,
              reviewNote,
            }),
          setReviewMessage,
          decision === "APPROVE" ? "Review completed." : "Request rejected.",
          "Unable to complete review."
        ),
    });
  };

  const review = (
    event: FormEvent<HTMLFormElement>,
    registration: RegistrationRecord,
    decision: "APPROVE" | "REJECT"
  ) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    requestReview(
      registration,
      decision,
      String(formData.get("reviewNote") ?? "")
    );
  };

  return (
    <main className="m-4 flex-1 space-y-6 rounded-md bg-white p-4">
      <ConfirmationDialog
        open={confirmation !== null}
        title={confirmation?.title ?? ""}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.confirmLabel ?? "Confirm"}
        confirmVariant={confirmation?.confirmVariant}
        onCancel={() => setConfirmation(null)}
        onConfirm={async () => confirmation ? confirmation.action() : false}
      />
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
                  {contact.type}: {contact.value} — {contact.student.user.name ?? "Student"} ({contact.student.admissionNumber ?? "Admission number not assigned"})
                </span>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setConfirmation({
                      title: "Remove trusted contact?",
                      description: (
                        <p>
                          This will permanently remove {contact.type.toLowerCase()}{" "}
                          <strong>{contact.value}</strong> from{" "}
                          {contact.student.user.name ?? "the student"}&apos;s trusted contacts.
                        </p>
                      ),
                      confirmLabel: "Remove contact",
                      confirmVariant: "danger",
                      action: () =>
                        runConfirmedAction(
                          () => removeTrustedGuardianContact(contact.id),
                          setContactMessage,
                          "Trusted contact removed.",
                          "Unable to remove contact."
                        ),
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
                  <p><strong>Student:</strong> {registration.student.user.name ?? "Student"} ({registration.student.admissionNumber ?? "Admission number not assigned"})</p>
                  <p><strong>Address:</strong> {registration.address}</p>
                  <p><strong>Blood type:</strong> {registration.bloodType}</p>
                  <p><strong>Contact verified:</strong> {registration.verifiedAt ? "Yes" : "No"}</p>
                  <p><strong>Submitted:</strong> {registration.createdAt.toLocaleString()}</p>
                </div>
                <form
                  onSubmit={(event) => review(event, registration, "APPROVE")}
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
                      const reviewNote = String(
                        new FormData(form).get("reviewNote") ?? ""
                      );
                      requestReview(registration, "REJECT", reviewNote);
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
