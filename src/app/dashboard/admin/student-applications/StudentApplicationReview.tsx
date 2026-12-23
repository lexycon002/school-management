"use client";

import { FormEvent, useState, useTransition, type ReactNode } from "react";
import ConfirmationDialog from "@/components/ConfirmationDialog";
import {
  editStudentApplication,
  listStudentVerificationPage,
  reviewStudentApplication,
  type StudentVerificationPageData,
} from "@/lib/applicationActions";
import { getSchoolGradeLabel } from "@/lib/studentRegistrationGrades";

type StudentApplication = StudentVerificationPageData["applications"][number];
type ReviewStatus = "ALL" | "PENDING" | "APPROVED" | "REJECTED";

function displayName(application: StudentApplication) {
  return [
    application.name,
    application.student?.otherName,
    application.student?.surname,
  ]
    .filter(Boolean)
    .join(" ");
}

function StudentApplicationCard({
  application,
  classes,
  disabled,
  onSave,
  onReview,
}: {
  application: StudentApplication;
  classes: StudentVerificationPageData["classes"];
  disabled: boolean;
  onSave: (details: Record<string, string>) => void;
  onReview: (input: Record<string, unknown>) => Promise<boolean>;
}) {
  const student = application.student;
  const requestedClassIsActive = Boolean(
    student &&
      student.classId !== null &&
      classes.some(
        (schoolClass) =>
          schoolClass.id === student.classId &&
          schoolClass.gradeId === student.gradeId
      )
  );
  const [classId, setClassId] = useState(
    requestedClassIsActive && student ? String(student.classId) : ""
  );
  const [reviewNote, setReviewNote] = useState("");
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: ReactNode;
    confirmLabel: string;
    confirmVariant: "primary" | "danger";
    input: Record<string, unknown>;
  } | null>(null);
  const eligibleClasses = classes.filter(
    (schoolClass) => schoolClass.gradeId === student?.gradeId
  );
  const applicantName = displayName(application) || application.email || "Student";
  const inconsistent = !student || application.isActive;
  const gradeLabel = student
    ? getSchoolGradeLabel(student.grade.level) ??
      `Unsupported level ${student.grade.level}`
    : "";

  const saveDetails = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    onSave({
      userId: application.id,
      firstName: String(formData.get("firstName") ?? ""),
      surname: String(formData.get("surname") ?? ""),
      otherName: String(formData.get("otherName") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      birthday: String(formData.get("birthday") ?? ""),
      sex: String(formData.get("sex") ?? ""),
      address: String(formData.get("address") ?? ""),
    });
  };

  const reject = () => {
    if (!reviewNote.trim()) {
      return;
    }
    setConfirmation({
      title: `Reject ${applicantName}'s application?`,
      description: (
        <>
          <p>This application will be rejected and will not proceed to admission.</p>
          {application.isActive && (
            <p>Rejecting this application will also deactivate the applicant&apos;s account.</p>
          )}
          <p><strong>Reason:</strong> {reviewNote.trim()}</p>
        </>
      ),
      confirmLabel: "Reject application",
      confirmVariant: "danger",
      input: {
        userId: application.id,
        decision: "REJECT",
        reviewNote: reviewNote.trim(),
      },
    });
  };

  const approve = () => {
    if (!student || !classId || application.isActive) {
      return;
    }
    const finalClass = classes.find(
      (schoolClass) => schoolClass.id === Number(classId)
    );
    if (!finalClass) {
      return;
    }
    const requestedAssignment = `Grade ${gradeLabel}${
      student.class ? ` — current class ${student.class.name}` : " — no class arm allocated"
    }`;
    const finalAssignment = `Grade ${gradeLabel} — ${finalClass.name}`;
    setConfirmation({
      title: `Approve ${applicantName}?`,
      description: (
        <>
          <p>Approval will verify this student application using the reviewed grade and class assignment.</p>
          <p><strong>Requested assignment:</strong> {requestedAssignment}</p>
          <p><strong>Verified assignment:</strong> {finalAssignment}</p>
          <p>Confirm that you reviewed the requested and verified assignment before approving.</p>
        </>
      ),
      confirmLabel: "Approve application",
      confirmVariant: "primary",
      input: {
        userId: application.id,
        decision: "APPROVE",
        reviewNote: reviewNote.trim(),
        assignmentReviewed: true,
        requestedClassId: student.classId,
        requestedGradeId: student.gradeId,
        verifiedClassId: Number(classId),
      },
    });
  };

  return (
    <article
      className={`space-y-4 rounded-lg border p-4 ${
        inconsistent ? "border-amber-300 bg-amber-50/40" : "border-gray-200"
      }`}
    >
      <ConfirmationDialog
        open={confirmation !== null}
        title={confirmation?.title ?? ""}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.confirmLabel ?? "Confirm"}
        confirmVariant={confirmation?.confirmVariant}
        onCancel={() => setConfirmation(null)}
        onConfirm={async () =>
          confirmation ? onReview(confirmation.input) : false
        }
      />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-gray-900">{applicantName}</h3>
          <p className="text-sm text-gray-600">
            {application.email ?? "No email"} · {application.phone ?? "No phone"}
          </p>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
          PENDING
        </span>
      </header>

      {inconsistent && (
        <div
          role="alert"
          className="rounded-md border border-amber-300 bg-white p-3 text-sm text-amber-950"
        >
          <p className="font-semibold">Application exception</p>
          {!student ? (
            <p>
              This account has no related Student record. It cannot be approved;
              no replacement record will be created. You may reject it with a
              reason or resolve the data issue through an authorized data
              correction process.
            </p>
          ) : (
            <p>
              This application is pending but its account is active. Approval
              and personal-detail changes are disabled. You may reject it with
              a reason; rejection will also deactivate the account.
            </p>
          )}
        </div>
      )}

      {student && (
        <>
          <form
            onSubmit={saveDetails}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            <label className="flex flex-col gap-1 text-sm">
              First name
              <input
                name="firstName"
                required
                maxLength={80}
                defaultValue={application.name ?? ""}
                className="rounded border p-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Last name
              <input
                name="surname"
                required
                maxLength={80}
                defaultValue={student.surname}
                className="rounded border p-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Other name
              <input
                name="otherName"
                maxLength={80}
                defaultValue={student.otherName ?? ""}
                className="rounded border p-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Email
              <input
                name="email"
                type="email"
                required
                defaultValue={application.email ?? ""}
                className="rounded border p-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Phone
              <input
                name="phone"
                type="tel"
                required
                defaultValue={student.phone ?? ""}
                className="rounded border p-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Date of birth
              <input
                name="birthday"
                type="date"
                required
                defaultValue={new Date(student.birthday)
                  .toISOString()
                  .slice(0, 10)}
                className="rounded border p-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Gender
              <select
                name="sex"
                defaultValue={student.sex}
                className="rounded border p-2"
              >
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm sm:col-span-2 lg:col-span-3">
              Address
              <input
                name="address"
                required
                maxLength={250}
                defaultValue={student.address}
                className="rounded border p-2"
              />
            </label>
            <p className="text-sm text-gray-600 sm:col-span-2 lg:col-span-3">
              {application.applicationStatus === "APPROVED"
                ? `Admission number: ${student.admissionNumber ?? "—"}`
                : `Application reference: ${student.applicationReference ?? "—"}`}{" "}
              · Submitted{" "}
              {new Date(application.createdAt).toLocaleString()}
            </p>
            <button
              type="submit"
              disabled={disabled || application.isActive}
              className="w-fit rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              Save personal corrections
            </button>
          </form>

          <section className="space-y-3 rounded-md bg-gray-50 p-3">
            <div>
              <h4 className="text-sm font-semibold">Assignment verification</h4>
              <p className="text-sm text-gray-700">
                Applicant selected grade: {gradeLabel}
                {student.class
                  ? ` · Existing class arm: ${student.class.name}`
                  : " · Awaiting class-arm allocation"}
                {student.class && !requestedClassIsActive && (
                  <span className="ml-2 font-medium text-amber-800">
                    (inactive or unavailable)
                  </span>
                )}
              </p>
            </div>
            <label className="flex max-w-md flex-col gap-1 text-sm">
              Allocate class arm within {gradeLabel}
              <select
                value={classId}
                onChange={(event) => setClassId(event.target.value)}
                disabled={disabled || inconsistent}
                className="rounded border bg-white p-2"
              >
                <option value="">Select an active class arm</option>
                {eligibleClasses.map((schoolClass) => (
                  <option key={schoolClass.id} value={schoolClass.id}>
                    {schoolClass.name}
                  </option>
                ))}
              </select>
            </label>
            {eligibleClasses.length === 0 && (
              <p className="text-sm text-amber-800">
                No active class arms are available for this grade. Approval is
                unavailable until an Admin activates or creates a matching class.
              </p>
            )}
          </section>
        </>
      )}

      <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-end">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
          Review note / rejection reason
          <textarea
            value={reviewNote}
            onChange={(event) => setReviewNote(event.target.value)}
            maxLength={500}
            rows={2}
            disabled={disabled}
            className="rounded border p-2"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          {student && (
            <button
              type="button"
              disabled={
                disabled ||
                application.isActive ||
                !classId ||
                !eligibleClasses.some(
                  (schoolClass) => schoolClass.id === Number(classId)
                )
              }
              onClick={approve}
              className="rounded-md bg-green-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              Approve
            </button>
          )}
          <button
            type="button"
            disabled={disabled || !reviewNote.trim()}
            onClick={reject}
            className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Reject
          </button>
        </div>
      </div>
    </article>
  );
}

function HistoryTable({ applications }: { applications: StudentApplication[] }) {
  if (applications.length === 0) {
    return (
      <p className="rounded-md bg-gray-50 p-4 text-sm text-gray-600">
        No reviewed applications match these filters.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-gray-50 text-gray-700">
          <tr>
            <th className="p-3">Applicant</th>
            <th className="p-3">Reference / admission</th>
            <th className="p-3">Assignment</th>
            <th className="p-3">Status</th>
            <th className="p-3">Reviewer / reviewed</th>
            <th className="p-3">Review note</th>
          </tr>
        </thead>
        <tbody>
          {applications.map((application) => (
            <tr key={application.id} className="border-t align-top">
              <td className="p-3">
                <div className="font-medium">{displayName(application) || "—"}</div>
                <div className="text-gray-600">{application.email ?? "—"}</div>
                <div className="text-gray-600">{application.phone ?? "—"}</div>
              </td>
              <td className="p-3">
                {application.applicationStatus === "APPROVED"
                  ? application.student?.admissionNumber ?? "—"
                  : application.student?.applicationReference ?? "—"}
              </td>
              <td className="p-3">
                {application.student
                  ? `Grade ${
                      getSchoolGradeLabel(application.student.grade.level) ??
                      `Unsupported level ${application.student.grade.level}`
                    } — ${
                      application.student.class?.name ??
                      "Awaiting class allocation"
                    }`
                  : "Student record missing"}
              </td>
              <td className="p-3">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    application.applicationStatus === "APPROVED"
                      ? "bg-green-100 text-green-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {application.applicationStatus}
                </span>
              </td>
              <td className="p-3">
                <div>
                  {application.reviewedBy?.name ??
                    application.reviewedBy?.email ??
                    "—"}
                </div>
                <div className="text-gray-600">
                  {application.reviewedAt?.toLocaleString() ?? "—"}
                </div>
              </td>
              <td className="max-w-56 whitespace-pre-wrap p-3">
                {application.reviewNote ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function StudentApplicationReview({
  initialData,
  initialError,
}: {
  initialData: StudentVerificationPageData | null;
  initialError: string;
}) {
  const [data, setData] = useState(initialData);
  const [error, setError] = useState(initialError);
  const [message, setMessage] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [draftStatus, setDraftStatus] = useState<ReviewStatus>("PENDING");
  const [activeSearch, setActiveSearch] = useState("");
  const [activeStatus, setActiveStatus] = useState<ReviewStatus>("PENDING");
  const [isPending, startTransition] = useTransition();

  const loadPage = (page: number, search: string, status: ReviewStatus) => {
    setError("");
    startTransition(async () => {
      try {
        const result = await listStudentVerificationPage({
          page,
          search,
          status,
        });
        if (!result.success) {
          setError(result.error);
          return;
        }
        setData(result.data);
        setActiveSearch(search);
        setActiveStatus(status);
      } catch {
        setError("Student applications could not be loaded. Please try again.");
      }
    });
  };

  const refreshCurrentPage = async () => {
    const currentPage = data?.page ?? 1;
    const result = await listStudentVerificationPage({
      page: currentPage,
      search: activeSearch,
      status: activeStatus,
    });
    if (!result.success) {
      setError(result.error);
      return;
    }
    setData(result.data);
    setError("");
  };

  const saveApplication = (details: Record<string, string>) => {
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await editStudentApplication(details);
        if (!result.success) {
          setError(result.error ?? "Student application could not be saved.");
          return;
        }
        setMessage("Student personal details saved.");
        await refreshCurrentPage();
      } catch {
        setError("Student application could not be saved. Please try again.");
      }
    });
  };

  const reviewApplication = (input: Record<string, unknown>): Promise<boolean> =>
    new Promise((resolve) => {
    setError("");
    setMessage("");
    startTransition(async () => {
      try {
        const result = await reviewStudentApplication(input);
        if (!result.success) {
          setError(result.error ?? "Application review could not be completed.");
          resolve(false);
          return;
        }
        setMessage(
          input.decision === "APPROVE"
            ? "Student application approved."
            : "Student application rejected."
        );
        await refreshCurrentPage();
        resolve(true);
      } catch {
        setError("Application review could not be completed. Please try again.");
        resolve(false);
      }
    });
    });

  const applications = data?.applications ?? [];
  const pendingApplications = applications.filter(
    (application) => application.applicationStatus === "PENDING"
  );
  const historicalApplications = applications.filter(
    (application) => application.applicationStatus !== "PENDING"
  );
  const inconsistentApplications = pendingApplications.filter(
    (application) => !application.student || application.isActive
  );

  return (
    <main className="m-4 flex-1 space-y-6 rounded-lg bg-white p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">
          Student Verification
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Review student applications and verify the requested class and grade
          before approval.
        </p>
      </header>

      {data && (
        <section
          aria-label="Application summary"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
        >
          {[
            ["Total applications", data.summary.total, "bg-blue-50 text-blue-900"],
            ["Pending", data.summary.pending, "bg-amber-50 text-amber-900"],
            ["Approved", data.summary.approved, "bg-green-50 text-green-900"],
            ["Rejected", data.summary.rejected, "bg-red-50 text-red-900"],
            ["Inconsistent pending", data.summary.inconsistent, "bg-orange-50 text-orange-900"],
          ].map(([label, count, style]) => (
            <div
              key={String(label)}
              className={`rounded-lg p-4 ${style}`}
            >
              <p className="text-sm">{label}</p>
              <p className="mt-1 text-2xl font-semibold">{count}</p>
            </div>
          ))}
        </section>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setActiveSearch(draftSearch.trim());
          setActiveStatus(draftStatus);
          loadPage(1, draftSearch.trim(), draftStatus);
        }}
        className="flex flex-col gap-3 rounded-lg border bg-gray-50 p-4 md:flex-row md:items-end"
      >
        <label className="flex flex-1 flex-col gap-1 text-sm">
          Search name, email, phone or admission number
          <input
            value={draftSearch}
            onChange={(event) => setDraftSearch(event.target.value)}
            maxLength={120}
            placeholder="Search applications"
            className="rounded-md border bg-white p-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Application status
          <select
            value={draftStatus}
            onChange={(event) =>
              setDraftStatus(event.target.value as ReviewStatus)
            }
            className="rounded-md border bg-white p-2"
          >
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="ALL">All applications</option>
          </select>
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={isPending}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Apply filters
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              setDraftSearch("");
              setDraftStatus("PENDING");
              loadPage(1, "", "PENDING");
            }}
            className="rounded-md border bg-white px-4 py-2 text-sm font-medium text-gray-700 disabled:opacity-50"
          >
            Clear
          </button>
        </div>
      </form>

      {message && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">
          {message}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-red-50 p-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() =>
              loadPage(data?.page ?? 1, activeSearch, activeStatus)
            }
            disabled={isPending}
            className="rounded border border-red-300 px-3 py-1 font-medium disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      {isPending && (
        <p role="status" className="text-sm text-blue-800">
          Loading applications…
        </p>
      )}

      {!data && !error && (
        <div className="rounded-md border border-dashed p-8 text-center text-sm text-gray-600">
          Loading student applications…
        </div>
      )}

      {data && (
        <>
          {inconsistentApplications.length > 0 && (
            <section
              aria-label="Application exceptions"
              className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4"
            >
              <h2 className="font-semibold text-amber-950">
                Exceptions requiring attention ({inconsistentApplications.length})
              </h2>
              <p className="text-sm text-amber-900">
                These pending accounts are missing a Student record or are
                unexpectedly active. They remain visible and cannot be
                approved; no Student records are created automatically.
              </p>
            </section>
          )}

          {pendingApplications.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-semibold">
                Applications awaiting review ({pendingApplications.length} on this page)
              </h2>
              {pendingApplications.map((application) => (
                <StudentApplicationCard
                  key={application.id}
                  application={application}
                  classes={data.classes}
                  disabled={isPending}
                  onSave={saveApplication}
                  onReview={reviewApplication}
                />
              ))}
            </section>
          )}

          {historicalApplications.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-semibold">Reviewed applications</h2>
              <HistoryTable applications={historicalApplications} />
            </section>
          )}

          {applications.length === 0 && (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <h2 className="font-medium text-gray-900">
                {activeStatus === "PENDING" && !activeSearch
                  ? "No student applications awaiting review"
                  : "No applications match these filters"}
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                {activeStatus === "PENDING" && !activeSearch
                  ? "New student registrations will appear here with their requested class and grade."
                  : "Try a different search term or status filter."}
              </p>
            </div>
          )}

          <footer className="flex flex-col gap-3 border-t pt-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-gray-600">
              Showing {data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1}
              {"–"}
              {Math.min(data.page * data.pageSize, data.total)} of {data.total} matching applications
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isPending || data.page <= 1}
                onClick={() =>
                  loadPage(data.page - 1, activeSearch, activeStatus)
                }
                className="rounded-md border px-3 py-2 disabled:opacity-50"
              >
                Previous
              </button>
              <span>
                Page {data.page} of {data.totalPages}
              </span>
              <button
                type="button"
                disabled={isPending || data.page >= data.totalPages}
                onClick={() =>
                  loadPage(data.page + 1, activeSearch, activeStatus)
                }
                className="rounded-md border px-3 py-2 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </footer>
        </>
      )}
    </main>
  );
}
