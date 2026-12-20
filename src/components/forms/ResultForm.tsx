"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import {
  createAssessmentResult,
  type ResultEntryOptions,
} from "@/lib/assessmentResultActions";
import {
  getGradeBandForScore,
  validateGradingBands,
} from "@/lib/assessmentGradingRules";

export default function ResultForm({
  options,
}: {
  options: ResultEntryOptions;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [assessmentValue, setAssessmentValue] = useState("");
  const [studentId, setStudentId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [score, setScore] = useState("");
  const [error, setError] = useState("");

  const [assessmentType, assessmentId] = assessmentValue.split(":");
  const assessment = options.assessments.find(
    (item) =>
      item.type === assessmentType && String(item.id) === assessmentId
  );
  const eligibleStudents = assessment
    ? options.students.filter((student) => student.classId === assessment.classId)
    : [];
  const eligibleSessions = assessment
    ? options.sessions.filter(
        (session) =>
          assessment.assessmentDate >= session.startDate &&
          assessment.assessmentDate <= session.endDate &&
          session.gradingScale?.isActive &&
          validateGradingBands(
            session.gradingScale.bands,
            session.gradingScale.maximumScore,
            true
          ).valid
      )
    : [];
  const selectedSession = options.sessions.find(
    (session) => session.id === sessionId
  );
  const selectedScale = selectedSession?.gradingScale;
  const previewBand = useMemo(() => {
    if (!selectedScale || score === "" || !Number.isInteger(Number(score))) {
      return null;
    }
    return getGradeBandForScore(Number(score), selectedScale.bands);
  }, [score, selectedScale]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!assessment || !studentId || !sessionId || score === "") {
      setError("Select an assessment, student, session, and score.");
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await createAssessmentResult({
          assessmentType: assessment.type,
          assessmentId: assessment.id,
          studentId,
          academicSessionId: sessionId,
          score,
        });
        if (!result.success) {
          setError(result.error ?? "The result could not be recorded.");
          return;
        }
        toast.success("Result recorded and published.");
        setAssessmentValue("");
        setStudentId("");
        setSessionId("");
        setScore("");
        router.refresh();
      } catch {
        setError("The result could not be recorded. Please try again.");
      }
    });
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Record a result</h2>
        <p className="mt-1 text-sm text-slate-600">
          Saving publishes the result immediately. A valid grading scale assigned to the selected academic session is required.
        </p>
      </div>
      {options.assessments.length === 0 || options.students.length === 0 ? (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          A result cannot be recorded until there are eligible students with class assignments and an assessment for your account.
        </p>
      ) : (
        <form
          onSubmit={submit}
          className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4"
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Exam or assignment
            <select
              value={assessmentValue}
              onChange={(event) => {
                setAssessmentValue(event.target.value);
                setStudentId("");
                setSessionId("");
                setScore("");
              }}
              required
              disabled={isPending}
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal"
            >
              <option value="">Select assessment</option>
              {options.assessments.map((item) => (
                <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>
                  {item.type === "EXAM" ? "Exam" : "Assignment"}: {item.title} · {item.className} · {item.assessmentDate}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Student
            <select
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
              required
              disabled={isPending || !assessment}
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal"
            >
              <option value="">Select student</option>
              {eligibleStudents.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </select>
            {assessment && eligibleStudents.length === 0 && (
              <span className="text-xs text-amber-800">
                No eligible students are assigned to this assessment&apos;s class.
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Academic session
            <select
              value={sessionId}
              onChange={(event) => {
                setSessionId(event.target.value);
                setScore("");
              }}
              required
              disabled={isPending || !assessment}
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal"
            >
              <option value="">Select session</option>
              {eligibleSessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.name} · {session.gradingScale?.name}
                </option>
              ))}
            </select>
            {assessment && eligibleSessions.length === 0 && (
              <span className="text-xs text-amber-800">
                No session covering this assessment date has a valid active grading scale.
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Score
            <input
              type="number"
              min={0}
              max={selectedScale?.maximumScore}
              step={1}
              value={score}
              onChange={(event) => setScore(event.target.value)}
              required
              disabled={isPending || !selectedScale}
              className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm font-normal"
            />
            {selectedScale && (
              <span className="text-xs text-slate-500">
                Whole-number score, from 0 to {selectedScale.maximumScore}.
              </span>
            )}
          </label>

          {score !== "" && selectedScale && (
            <p
              role="status"
              className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900 md:col-span-2 xl:col-span-4"
            >
              {previewBand
                ? `Preview: ${previewBand.code} — ${previewBand.interpretation}`
                : "This score is not covered by the selected grading scale."}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700 md:col-span-2 xl:col-span-4">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={
              isPending ||
              !assessment ||
              !studentId ||
              !sessionId ||
              !score ||
              !previewBand
            }
            className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50 md:col-span-2 xl:col-span-4 xl:justify-self-start"
          >
            {isPending ? "Saving result..." : "Save and publish result"}
          </button>
        </form>
      )}
    </section>
  );
}
