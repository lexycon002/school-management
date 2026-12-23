"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import ConfirmationDialog from "@/components/ConfirmationDialog";
import {
  bulkReviewTeacherApplications,
  reviewTeacherApplication,
} from "@/lib/applicationActions";

type TeacherApplication = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  applicationStatus: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: Date;
  reviewedAt: Date | null;
  reviewNote: string | null;
  reviewedBy: { name: string | null; email: string | null } | null;
};

const TeacherApplicationReview = ({
  pending,
  history,
}: {
  pending: TeacherApplication[];
  history: TeacherApplication[];
}) => {
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: ReactNode;
    confirmLabel: string;
    confirmVariant: "primary" | "danger";
    action: () => Promise<boolean>;
  } | null>(null);

  const review = (
    userId: string,
    decision: "APPROVE" | "REJECT",
    reviewNote: string
  ): Promise<boolean> => {
    if (decision === "REJECT" && !reviewNote.trim()) {
      setMessage("A reason is required to reject an application.");
      return Promise.resolve(false);
    }

    return new Promise((resolve) => startTransition(async () => {
      try {
        const response = await reviewTeacherApplication({ userId, decision, reviewNote });
        setMessage(response.success ? "Application review saved." : response.error ?? "Unable to review application.");
        if (response.success) {
          setSelected((current) => current.filter((id) => id !== userId));
          router.refresh();
        }
        resolve(response.success);
      } catch {
        setMessage("Unable to review application. Please try again.");
        resolve(false);
      }
    }));
  };

  const approveSelected = (userIds: string[]): Promise<boolean> => {
    return new Promise((resolve) => startTransition(async () => {
      try {
        const response = await bulkReviewTeacherApplications({
          userIds,
          decision: "APPROVE",
        });
        setMessage(response.success ? "Selected teacher applications approved." : response.error ?? "Unable to approve selected applications.");
        if (response.success) {
          setSelected([]);
          router.refresh();
        }
        resolve(response.success);
      } catch {
        setMessage("Unable to approve selected applications. Please try again.");
        resolve(false);
      }
    }));
  };

  const requestBulkApproval = () => {
    if (selected.length === 0) {
      setMessage("Select at least one pending teacher.");
      return;
    }
    const names = pending
      .filter((application) => selected.includes(application.id))
      .map((application) => application.name ?? application.email ?? "Teacher");
    const userIds = [...selected];
    setConfirmation({
      title: `Approve ${userIds.length} selected teacher application${userIds.length === 1 ? "" : "s"}?`,
      description: (
        <>
          <p>Approved applicants will be marked as verified teachers and can proceed as teacher accounts.</p>
          <p><strong>Selected applicants:</strong> {names.join(", ")}</p>
        </>
      ),
      confirmLabel: `Approve ${userIds.length} application${userIds.length === 1 ? "" : "s"}`,
      confirmVariant: "primary",
      action: () => approveSelected(userIds),
    });
  };

  const requestReview = (
    application: TeacherApplication,
    decision: "APPROVE" | "REJECT",
    reviewNote: string
  ) => {
    if (decision === "REJECT" && !reviewNote.trim()) {
      setMessage("A reason is required to reject an application.");
      return;
    }

    const applicantName = application.name ?? application.email ?? "Teacher";
    setConfirmation({
      title: `${decision === "APPROVE" ? "Approve" : "Reject"} ${applicantName}'s application?`,
      description: (
        <>
          <p>
            {decision === "APPROVE"
              ? "Approval will verify this applicant as a teacher."
              : "This teacher application will be rejected and will not proceed as a verified teacher."}
          </p>
          {decision === "REJECT" && <p><strong>Reason:</strong> {reviewNote.trim()}</p>}
        </>
      ),
      confirmLabel: decision === "APPROVE" ? "Approve application" : "Reject application",
      confirmVariant: decision === "APPROVE" ? "primary" : "danger",
      action: () => review(application.id, decision, reviewNote),
    });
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
      <h1 className="text-xl font-semibold">Pending Teacher Verification</h1>
      {message && <p role="status" className="text-sm text-blue-800">{message}</p>}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Applications awaiting review ({pending.length})</h2>
          <button type="button" disabled={isPending || selected.length === 0} onClick={requestBulkApproval} className="rounded-md bg-green-700 px-4 py-2 text-white disabled:opacity-50">
            {isPending ? "Processing..." : `Approve selected (${selected.length})`}
          </button>
        </div>
        {pending.length === 0 ? <p className="text-sm text-gray-600">There are no teacher applications awaiting review.</p> : (
          pending.map((application) => (
            <article key={application.id} className="rounded-md border p-4">
              <label className="mb-3 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(application.id)}
                  onChange={(event) => setSelected((current) =>
                    event.target.checked
                      ? [...current, application.id]
                      : current.filter((id) => id !== application.id)
                  )}
                />
                Select for bulk approval
              </label>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p><strong>Applicant:</strong> {application.name}</p>
                <p><strong>Email:</strong> {application.email}</p>
                <p><strong>Phone:</strong> {application.phone ?? "Not provided"}</p>
                <p><strong>Submitted:</strong> {application.createdAt.toLocaleString()}</p>
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-3 border-t pt-4">
                <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">Review note / rejection reason
                  <input id={`teacher-note-${application.id}`} maxLength={500} className="rounded border p-2" />
                </label>
                <button type="button" disabled={isPending} onClick={() => requestReview(application, "APPROVE", (document.getElementById(`teacher-note-${application.id}`) as HTMLInputElement | null)?.value ?? "")} className="rounded-md bg-green-700 px-4 py-2 text-white disabled:opacity-50">
                  Approve
                </button>
                <button type="button" disabled={isPending} onClick={() => requestReview(application, "REJECT", (document.getElementById(`teacher-note-${application.id}`) as HTMLInputElement | null)?.value ?? "")} className="rounded-md bg-red-700 px-4 py-2 text-white disabled:opacity-50">
                  Reject
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Review history</h2>
        {history.length === 0 ? <p className="text-sm text-gray-600">No teacher decisions have been recorded.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b"><th className="p-2">Applicant</th><th className="p-2">Email</th><th className="p-2">Decision</th><th className="p-2">Reviewer</th><th className="p-2">Reviewed</th><th className="p-2">Note</th></tr></thead>
              <tbody>{history.map((application) => (
                <tr key={application.id} className="border-b">
                  <td className="p-2">{application.name}</td>
                  <td className="p-2">{application.email}</td>
                  <td className="p-2">{application.applicationStatus}</td>
                  <td className="p-2">{application.reviewedBy?.name ?? application.reviewedBy?.email ?? "—"}</td>
                  <td className="p-2">{application.reviewedAt?.toLocaleString() ?? "—"}</td>
                  <td className="p-2">{application.reviewNote ?? "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
};

export default TeacherApplicationReview;
