"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Play,
  Search,
} from "lucide-react";
import Link from "next/link";
import ConfirmationDialog from "@/components/ConfirmationDialog";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  executeBaselineBatchAction,
  loadBaselineCandidatesAction,
  loadBaselineManagementAction,
  loadBaselineReportAction,
  prepareBaselineAction,
  revalidateBaselineCandidateAction,
  searchApprovedBaselineStudentsAction,
} from "@/lib/studentPlacementBaselineActions";
import {
  getBaselinePreviewState,
  hasNoEligibleBaselineCandidates,
} from "@/lib/studentPlacementBaselineRules";
import type {
  ApprovedBaselineStudentOption,
  StudentPlacementBaselineCandidatePage,
  StudentPlacementBaselineManagementData,
  StudentPlacementBaselineReport,
  StudentPlacementBaselineSelectors,
} from "@/lib/studentPlacementService";

type Props = {
  initialManagement: StudentPlacementBaselineManagementData;
  selectors: StudentPlacementBaselineSelectors;
  initialReport: StudentPlacementBaselineReport | null;
  initialCandidates: StudentPlacementBaselineCandidatePage | null;
};

type Method = "INDIVIDUAL" | "CLASS" | "GRADE" | "ALL";
const pageSize = 25;

const methodLabels: Record<Method, string> = {
  INDIVIDUAL: "Individual student",
  CLASS: "Bulk by class",
  GRADE: "Bulk by grade",
  ALL: "All approved students",
};

function statusLabel(status: string) {
  return status
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default function StudentPlacementBaselineManager({
  initialManagement,
  selectors,
  initialReport,
  initialCandidates,
}: Props) {
  const initialMethod: Method =
    initialReport && initialReport.method in methodLabels
      ? (initialReport.method as Method)
      : "ALL";
  const initialClass =
    initialMethod === "CLASS"
      ? selectors.classes.find(
          (schoolClass) => String(schoolClass.id) === initialReport?.scopeId
        )
      : undefined;
  const initialCandidate = initialCandidates?.candidates[0];
  const [management, setManagement] = useState(initialManagement);
  const [report, setReport] = useState(initialReport);
  const [candidatePage, setCandidatePage] = useState(initialCandidates);
  const [method, setMethod] = useState<Method>(initialMethod);
  const [cutoverDate, setCutoverDate] = useState(
    initialReport?.cutoverDate ?? initialManagement.activeSession?.startDate ?? ""
  );
  const [gradeId, setGradeId] = useState(
    initialMethod === "GRADE"
      ? initialReport?.scopeId ?? ""
      : initialClass
        ? String(initialClass.gradeId)
        : ""
  );
  const [classId, setClassId] = useState(
    initialMethod === "CLASS" ? initialReport?.scopeId ?? "" : ""
  );
  const [studentSearch, setStudentSearch] = useState("");
  const [students, setStudents] = useState<ApprovedBaselineStudentOption[]>([]);
  const [studentId, setStudentId] = useState(
    initialMethod === "INDIVIDUAL" ? initialReport?.scopeId ?? "" : ""
  );
  const [targetGradeId, setTargetGradeId] = useState(
    String(initialCandidate?.targetGradeId ?? "")
  );
  const [targetClassId, setTargetClassId] = useState(
    String(initialCandidate?.targetClassId ?? "")
  );
  const [freshSnapshotToken, setFreshSnapshotToken] = useState<string | null>(null);
  const freshPreparationInFlight = useRef(false);
  const [selectedRunId, setSelectedRunId] = useState(initialReport?.runId ?? "");
  const [candidateStatus, setCandidateStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    description: ReactNode;
    confirmLabel: string;
    confirmVariant?: "primary" | "danger";
    action: () => Promise<boolean>;
  } | null>(null);

  const activeSession = management.activeSession;
  const selectedStudent = students.find((student) => student.id === studentId);
  const selectedCandidate = candidatePage?.candidates.find(
    (candidate) => candidate.studentId === studentId
  );
  const selectedGrade = selectors.grades.find((grade) => String(grade.id) === gradeId);
  const availableClasses = selectors.classes.filter(
    (schoolClass) => String(schoolClass.gradeId) === gradeId
  );
  const availableTargetClasses = selectors.classes.filter(
    (schoolClass) => String(schoolClass.gradeId) === targetGradeId
  );
  const sameActiveRun =
    Boolean(report && activeSession) &&
    report?.academicSessionId === activeSession?.id;
  const leaseActive =
    report?.status === "RUNNING" &&
    report.executionLeaseUntil !== null &&
    new Date(report.executionLeaseUntil).getTime() > Date.now();

  const refreshCandidates = async (
    runId: string,
    page = 1,
    nextSearch = search,
    nextStatus = candidateStatus
  ): Promise<StudentPlacementBaselineCandidatePage | null> => {
    try {
      const result = await loadBaselineCandidatesAction({
        runId,
        page,
        pageSize,
        search: nextSearch,
        status: nextStatus,
      });
      if (!result.success) {
        setErrorMessage(result.error);
        return null;
      }
      setCandidatePage(result.data);
      return result.data;
    } catch {
      setErrorMessage("Candidate data could not be loaded. Confirm Admin access and retry.");
      return null;
    }
  };

  const selectRun = async (runId: string) => {
    setErrorMessage(null);
    setNotice(null);
    setSelectedRunId(runId);
    if (!runId) {
      setReport(null);
      setCandidatePage(null);
      return;
    }
    setBusy(true);
    try {
      const [reportResult, managementResult] = await Promise.all([
        loadBaselineReportAction(runId),
        loadBaselineManagementAction(),
      ]);
      if (!reportResult.success) {
        setErrorMessage(reportResult.error);
        return;
      }
      if (!managementResult.success) {
        setErrorMessage(managementResult.error);
        return;
      }
      setReport(reportResult.data);
      setManagement(managementResult.data);
      setCutoverDate(reportResult.data.cutoverDate);
      setSearch("");
      setSearchDraft("");
      setCandidateStatus("ALL");
      const candidates = await refreshCandidates(runId, 1, "", "ALL");
      const selectedMethod = reportResult.data.method as Method;
      const selectedClass =
        selectedMethod === "CLASS"
          ? selectors.classes.find(
              (schoolClass) => String(schoolClass.id) === reportResult.data.scopeId
            )
          : undefined;
      setMethod(selectedMethod);
      setGradeId(
        selectedMethod === "GRADE"
          ? reportResult.data.scopeId ?? ""
          : selectedClass
            ? String(selectedClass.gradeId)
            : ""
      );
      setClassId(
        selectedMethod === "CLASS" ? reportResult.data.scopeId ?? "" : ""
      );
      setStudentId(
        selectedMethod === "INDIVIDUAL" ? reportResult.data.scopeId ?? "" : ""
      );
      setTargetClassId(
        String(candidates?.candidates[0]?.targetClassId ?? "")
      );
      setTargetGradeId(
        String(candidates?.candidates[0]?.targetGradeId ?? "")
      );
    } catch {
      setErrorMessage("The baseline run could not be loaded. Confirm Admin access and retry.");
    } finally {
      setBusy(false);
    }
  };

  const searchStudents = async () => {
    const query = studentSearch.trim();
    if (query.length < 2) {
      setStudents([]);
      return;
    }
    setErrorMessage(null);
    setBusy(true);
    try {
      const result = await searchApprovedBaselineStudentsAction({ search: query });
      if (!result.success) {
        setErrorMessage(result.error);
        return;
      }
      setStudents(result.data);
      setStudentId("");
    } catch {
      setErrorMessage("Approved students could not be searched. Confirm Admin access and retry.");
    } finally {
      setBusy(false);
    }
  };

  const buildPreparationInput = (): Record<string, string | number> | null => {
    if (!activeSession) {
      setErrorMessage("Create and activate an academic session first.");
      return null;
    }
    const input: Record<string, string | number> = { cutoverDate, method };
    if (method === "INDIVIDUAL") {
      if (!studentId || !targetClassId || !targetGradeId) {
        setErrorMessage("Choose an approved student and intended class and grade.");
        return null;
      }
      Object.assign(input, {
        studentId,
        classId: Number(targetClassId),
        gradeId: Number(targetGradeId),
      });
    } else if (method === "CLASS") {
      if (!classId || !gradeId) {
        setErrorMessage("Choose a grade and class arm.");
        return null;
      }
      Object.assign(input, { scopeId: classId, gradeId: Number(gradeId) });
    } else if (method === "GRADE") {
      if (!gradeId) {
        setErrorMessage("Choose a grade.");
        return null;
      }
      Object.assign(input, { scopeId: gradeId });
    }
    return input;
  };

  const savePreparation = async (
    input: Record<string, string | number>
  ): Promise<boolean> => {
    setErrorMessage(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await prepareBaselineAction(input);
      if (!result.success) {
        setErrorMessage(result.error);
        return false;
      }
      setReport(result.data);
      setSelectedRunId(result.data.runId);
      setCutoverDate(result.data.cutoverDate);
      setSearch("");
      setSearchDraft("");
      setCandidateStatus("ALL");
      setNotice("Snapshot prepared. No StudentPlacement records were created.");
      const [managementResult, candidateResult] = await Promise.all([
        loadBaselineManagementAction(),
        loadBaselineCandidatesAction({
          runId: result.data.runId,
          page: 1,
          pageSize,
          search: "",
          status: "ALL",
        }),
      ]);
      if (managementResult.success) setManagement(managementResult.data);
      else setErrorMessage(managementResult.error);
      if (candidateResult.success) {
        setCandidatePage(candidateResult.data);
      } else {
        setErrorMessage(candidateResult.error);
      }
      return candidateResult.success;
    } catch {
      setErrorMessage("The snapshot was prepared, but its report could not be loaded. Refresh the run.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const prepareSnapshot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = buildPreparationInput();
    if (input) await savePreparation(input);
  };

  const prepareFreshSnapshot = async () => {
    if (!report || freshPreparationInFlight.current) return;
    const input = buildPreparationInput();
    if (!input) return;
    setConfirmation({
      title: "Prepare a new candidate snapshot?",
      description: (
        <p>
          The existing run and all candidate results will remain unchanged in
          history. Preparing a snapshot does not create placements.
        </p>
      ),
      confirmLabel: "Prepare snapshot",
      action: async () => {
        if (freshPreparationInFlight.current) return false;
        freshPreparationInFlight.current = true;
        try {
          const token = freshSnapshotToken ?? window.crypto.randomUUID();
          setFreshSnapshotToken(token);
          input.freshSnapshotToken = token;
          const succeeded = await savePreparation(input);
          if (succeeded) setFreshSnapshotToken(null);
          return succeeded;
        } finally {
          freshPreparationInFlight.current = false;
        }
      },
    });
  };

  const startOrResume = async () => {
    if (!report) return;
    const confirmedReport = report;
    const individualAssignmentNotice =
      confirmedReport.method === "INDIVIDUAL"
        ? " This also updates the student's current Student.classId and Student.gradeId to the reviewed intended class and grade."
        : "";
    setConfirmation({
      title: `Create baseline placements for ${confirmedReport.pending} pending candidates?`,
      description: (
        <p>
          This will process {confirmedReport.pending} pending candidates in{" "}
          <strong>{confirmedReport.sessionName}</strong>, effective{" "}
          <strong>{confirmedReport.cutoverDate}</strong>. Existing current
          placements will not be overwritten.{individualAssignmentNotice}
        </p>
      ),
      confirmLabel: "Create placements",
      action: async () => {
        setErrorMessage(null);
        setNotice("Processing candidates in independent database transactions.");
        setBusy(true);
        let executionToken: string | undefined;
        let batchLimit = 0;
        try {
          while (batchLimit < 10_000) {
            const result = await executeBaselineBatchAction({
              runId: confirmedReport.runId,
              cutoverDate: confirmedReport.cutoverDate,
              confirmed: true,
              confirmStudentAssignmentUpdate: confirmedReport.method === "INDIVIDUAL",
              executionToken,
              batchSize: 10,
            });
            if (!result.success) {
              setErrorMessage(result.error);
              setNotice(null);
              return false;
            }
            const current = result.data;
            setReport(current);
            await refreshCandidates(current.runId, candidatePage?.page ?? 1);
            if (current.status !== "RUNNING") {
              setNotice(
                current.status === "COMPLETED"
                  ? "Baseline operation completed."
                  : "Processing stopped safely. Review the failure details, correct the cause, and resume."
              );
              const history = await loadBaselineManagementAction();
              if (history.success) setManagement(history.data);
              return true;
            }
            executionToken = current.executionToken;
            if (!executionToken) {
              setErrorMessage("Execution ownership could not be confirmed. Refresh the run before resuming.");
              setNotice(null);
              return false;
            }
            batchLimit += 1;
          }
          setErrorMessage("The request reached its safety limit. Resume the run to process remaining candidates.");
          setNotice(null);
          return false;
        } catch {
          setErrorMessage("Baseline processing was interrupted. Refresh the run before resuming.");
          setNotice(null);
          return false;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const revalidateCandidate = async (candidateId: string) => {
    if (!report) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const result = await revalidateBaselineCandidateAction({
        runId: report.runId,
        studentId: candidateId,
      });
      if (!result.success) {
        setErrorMessage(result.error);
        return;
      }
      setReport(result.data);
      setNotice("Candidate rechecked. Only candidates that pass current validation return to pending.");
      await refreshCandidates(report.runId, candidatePage?.page ?? 1);
    } catch {
      setErrorMessage("The candidate could not be revalidated. Refresh the run and retry.");
    } finally {
      setBusy(false);
    }
  };

  const refreshReport = async () => {
    if (!selectedRunId) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const [reportResult, historyResult] = await Promise.all([
        loadBaselineReportAction(selectedRunId),
        loadBaselineManagementAction(),
      ]);
      if (!reportResult.success) setErrorMessage(reportResult.error);
      else setReport(reportResult.data);
      if (!historyResult.success) setErrorMessage(historyResult.error);
      else setManagement(historyResult.data);
      await refreshCandidates(
        selectedRunId,
        candidatePage?.page ?? 1,
        search,
        candidateStatus
      );
    } catch {
      setErrorMessage("Baseline status could not be refreshed. Retry the request.");
    } finally {
      setBusy(false);
    }
  };

  const submitCandidateSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = searchDraft.trim();
    setSearch(next);
    if (report) await refreshCandidates(report.runId, 1, next, candidateStatus);
  };

  const updateStatusFilter = async (next: string) => {
    setCandidateStatus(next);
    if (report) await refreshCandidates(report.runId, 1, search, next);
  };

  const updateMethod = (next: Method) => {
    setMethod(next);
    setGradeId("");
    setClassId("");
    setStudentId("");
    setStudents([]);
  };

  return (
    <main className="space-y-6 p-4 sm:p-6 lg:p-8">
      <ConfirmationDialog
        open={confirmation !== null}
        title={confirmation?.title ?? ""}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.confirmLabel ?? "Confirm"}
        confirmVariant={confirmation?.confirmVariant}
        onCancel={() => setConfirmation(null)}
        onConfirm={async () => confirmation ? confirmation.action() : false}
      />
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-sky-700">Student placements</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Baseline management
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            Create initial placement records individually or from a reviewed, persistent student snapshot.
          </p>
        </div>
        <Link
          href="/dashboard/admin/academic-configuration"
          className="text-sm font-semibold text-sky-700 hover:text-sky-900"
        >
          Academic Configuration
        </Link>
      </header>

      <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active academic session</p>
        <p className="mt-2 text-xl font-semibold text-slate-900">
          {activeSession?.name ?? "No active session"}
        </p>
        <p className="mt-1 text-sm text-slate-500">
          {activeSession
            ? `${activeSession.startDate} – ${activeSession.endDate}`
            : "Create and activate a session in Academic Configuration before baseline preparation."}
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Prepare and preview</h2>
        <p className="mt-1 text-sm text-slate-500">
          Preparation stores candidates and exceptions only. Placement creation requires the confirmation below.
        </p>
        <form onSubmit={prepareSnapshot} className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-600">Creation method</span>
              <select
                value={method}
                onChange={(event) => updateMethod(event.target.value as Method)}
                disabled={busy}
                className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                {Object.entries(methodLabels).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>

            {method === "CLASS" && (
              <>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-600">Grade</span>
                  <select
                    value={gradeId}
                    onChange={(event) => {
                      setGradeId(event.target.value);
                      setClassId("");
                    }}
                    disabled={busy}
                    className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="">Select grade</option>
                    {selectors.grades.map((grade) => (
                      <option key={grade.id} value={grade.id}>
                        {grade.name}{grade.isActive ? "" : " (inactive)"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-600">Class arm</span>
                  <select
                    value={classId}
                    onChange={(event) => setClassId(event.target.value)}
                    disabled={!gradeId || busy}
                    className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="">Select class</option>
                    {availableClasses.map((schoolClass) => (
                      <option key={schoolClass.id} value={schoolClass.id}>
                        {schoolClass.name}{schoolClass.isActive && schoolClass.gradeIsActive ? "" : " (inactive)"}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            {method === "GRADE" && (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-600">Grade</span>
                <select
                  value={gradeId}
                  onChange={(event) => setGradeId(event.target.value)}
                  disabled={busy}
                  className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="">Select grade</option>
                  {selectors.grades.map((grade) => (
                    <option key={grade.id} value={grade.id}>
                      {grade.name}{grade.isActive ? "" : " (inactive)"}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {method === "INDIVIDUAL" && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="baseline-student-search" className="text-xs font-medium text-slate-600">
                    Search approved student
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="baseline-student-search"
                      value={studentSearch}
                      onChange={(event) => setStudentSearch(event.target.value)}
                      placeholder="Name or admission number"
                      className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void searchStudents()}
                      disabled={busy || studentSearch.trim().length < 2}
                      className="rounded-lg border border-slate-200 px-3 text-sm font-semibold disabled:opacity-50"
                    >
                      Search
                    </button>
                  </div>
                </div>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-600">Student</span>
                  <select
                    value={studentId}
                    onChange={(event) => {
                      const nextStudent = students.find((item) => item.id === event.target.value);
                      setStudentId(event.target.value);
                      if (nextStudent) {
                        setTargetGradeId(String(nextStudent.gradeId));
                        setTargetClassId(
                          nextStudent.classId === null
                            ? ""
                            : String(nextStudent.classId)
                        );
                      }
                    }}
                    disabled={busy || (students.length === 0 && !selectedCandidate)}
                    className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="">Select student</option>
                    {studentId &&
                      selectedCandidate &&
                      !students.some((student) => student.id === studentId) && (
                        <option value={studentId}>
                          {selectedCandidate.studentName} · {selectedCandidate.admissionNumber ?? studentId}
                        </option>
                      )}
                    {students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.name} · {student.admissionNumber ?? student.id}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="text-xs text-slate-600 md:col-span-3">
                  {selectedStudent
                    ? `Current assignment: ${selectedStudent.className ?? "No class assigned"} · ${selectedStudent.gradeName}`
                    : selectedCandidate
                      ? `Reviewed snapshot assignment: ${selectedCandidate.className ?? "Missing class"} · ${selectedCandidate.gradeName ?? "Missing grade"}`
                      : "Search and select an approved student to see the current assignment."}
                </div>
                {selectedStudent?.classId === null && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 md:col-span-3">
                    This approved student has no class-arm assignment. The baseline preview will report an exception; choosing an intended class here does not make the student eligible.
                  </p>
                )}
                {studentId && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900 md:col-span-3">
                    Confirming this individual baseline will create a placement history record and also update the student&apos;s current Student.classId and Student.gradeId to the intended class and grade. Review this assignment change separately before continuing.
                  </p>
                )}
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-600">Intended grade</span>
                  <select
                    value={targetGradeId}
                    onChange={(event) => {
                      setTargetGradeId(event.target.value);
                      setTargetClassId("");
                    }}
                    disabled={!studentId || busy}
                    className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="">Select grade</option>
                    {selectors.grades.map((grade) => (
                      <option key={grade.id} value={grade.id}>
                        {grade.name}{grade.isActive ? "" : " (inactive)"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-slate-600">Intended class</span>
                  <select
                    value={targetClassId}
                    onChange={(event) => setTargetClassId(event.target.value)}
                    disabled={!targetGradeId || busy}
                    className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="">Select class</option>
                    {availableTargetClasses.map((schoolClass) => (
                      <option key={schoolClass.id} value={schoolClass.id}>
                        {schoolClass.name}{schoolClass.isActive && schoolClass.gradeIsActive ? "" : " (inactive)"}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-600">Effective date</span>
              <input
                type="date"
                required
                value={cutoverDate}
                min={activeSession?.startDate}
                max={activeSession?.endDate}
                onChange={(event) => setCutoverDate(event.target.value)}
                disabled={!activeSession || busy}
                className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-100"
              />
            </label>
          </div>

          {selectedGrade && !selectedGrade.isActive && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              This grade is inactive. Selected students will appear as exceptions and no placements will be created until it is active.
            </p>
          )}
          <button
            type="submit"
            disabled={!activeSession || !cutoverDate || busy}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Preparing..." : "Prepare and preview"}
          </button>
          <button
            type="button"
            onClick={() => void prepareFreshSnapshot()}
            disabled={
              !activeSession ||
              !cutoverDate ||
              busy ||
              !report ||
              report.status === "RUNNING"
            }
            className="ml-2 inline-flex min-h-10 items-center justify-center rounded-lg border border-sky-200 bg-white px-4 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Prepare fresh snapshot
          </button>
        </form>
      </section>

      {errorMessage && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {errorMessage}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          {notice}
        </div>
      )}

      {report && (
        <>
          {(() => {
            const selectedCount =
              candidatePage?.summary.selected ?? report.eligible;
            const previewState = getBaselinePreviewState({
              total: selectedCount,
              pending:
                candidatePage?.summary.eligible ?? report.pending,
              created: report.created,
              skipped: report.skipped,
              exceptions: report.exceptions,
              status: report.status,
            });
            const stateContent: Record<
              ReturnType<typeof getBaselinePreviewState>,
              { title: string; description: string }
            > = {
              NO_CANDIDATES: {
                title: "No candidates found",
                description:
                  "No approved students were included in this snapshot. After students are approved, prepare a fresh snapshot to include them.",
              },
              CANDIDATES_NONE_ELIGIBLE: {
                title: "Candidates found, but none are eligible",
                description:
                  "Review the exception and skipped counts below. No placement can be created until a candidate is eligible.",
              },
              AWAITING_PROCESSING: {
                title: "Candidates are awaiting processing",
                description:
                  "Review the candidate preview before confirming placement creation.",
              },
              COMPLETED_WITH_PLACEMENTS: {
                title: "Baseline completed with placements",
                description: `${report.created} placement(s) were created.${report.exceptions > 0 ? ` ${report.exceptions} candidate(s) remain exceptions.` : ""}`,
              },
              COMPLETED_WITH_EXCEPTIONS: {
                title: "Baseline completed with exceptions",
                description: `${report.exceptions} candidate(s) could not be placed. Review their reasons and prepare a fresh snapshot if the student population or selection has changed.`,
              },
              COMPLETED_WITH_SKIPS: {
                title: "Candidates found, but none were eligible for creation",
                description: `${report.skipped} candidate(s) were skipped because existing placements were preserved.`,
              },
            };
            const content = stateContent[previewState];
            return (
              <section
                role="status"
                aria-live="polite"
                className={`rounded-xl border p-4 ${
                  previewState === "NO_CANDIDATES"
                    ? "border-amber-200 bg-amber-50 text-amber-950"
                    : "border-sky-100 bg-sky-50 text-sky-950"
                }`}
              >
                <h2 className="font-semibold">{content.title}</h2>
                <p className="mt-1 text-sm">{content.description}</p>
                {hasNoEligibleBaselineCandidates({
                  total: selectedCount,
                  pending:
                    candidatePage?.summary.eligible ?? report.pending,
                  created: report.created,
                }) && (
                    <p className="mt-1 text-sm font-medium">
                      Candidates were found, but none were eligible for placement creation.
                    </p>
                  )}
              </section>
            );
          })()}

          <section aria-label="Candidate preview" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Metric label="Total selected students" value={candidatePage?.summary.selected ?? report.eligible} />
            <Metric label="Eligible for creation" value={candidatePage?.summary.eligible ?? report.pending} />
            <Metric label="Existing placements" value={candidatePage?.summary.existingPlacements ?? report.skipped} />
            <Metric label="Invalid class/grade" value={candidatePage?.summary.invalidAssignments ?? 0} />
            <Metric label="Inactive class/grade" value={candidatePage?.summary.inactiveStructures ?? 0} />
            <Metric label="Changed since preview" value={candidatePage?.summary.staleAssignments ?? 0} />
            <Metric label="Other exceptions" value={candidatePage?.summary.otherExceptions ?? report.exceptions} />
          </section>
          <section aria-label="Baseline preview and report" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Selected students" value={report.eligible} hint={`${methodLabels[report.method as Method] ?? report.method} · ${report.sessionName}`} />
            <Metric label="Pending / eligible" value={report.pending} hint={`${report.cutoverDate} effective date`} />
            <Metric label="Created" value={report.created} />
            <Metric label="Existing placements / skipped" value={report.skipped} />
            <Metric label="Exceptions" value={report.exceptions} />
            <Metric label="Failed batches" value={report.failedBatches} hint={`${report.databaseFailures} database failures`} />
            <Metric label="Remaining candidates" value={report.remaining} />
            <Metric
              label="Completion"
              value={report.eligible === 0 ? "—" : `${report.completionPercent}%`}
              hint={report.eligible === 0 ? "No candidates to process" : statusLabel(report.status)}
            />
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            <p>
              Operation: <strong>{methodLabels[report.method as Method] ?? report.method}</strong>
              {report.scopeId ? ` · scope ${report.scopeId}` : ""}
              {" · "}Admin <strong>{report.adminName}</strong>
              {" · "}prepared {new Date(report.createdAt).toLocaleString()}
            </p>
            {!sameActiveRun && (
              <p className="mt-2 text-amber-800">
                This run belongs to another or inactive session. It can be reviewed, but not resumed.
              </p>
            )}
            {report.lastFailedBatch && (
              <p className="mt-2 text-red-800">
                Latest batch failed for {report.lastFailedBatch.candidateCount} candidate(s): {report.lastFailedBatch.message}
              </p>
            )}
            {report.status === "RUNNING" && (
              <p className="mt-2 text-amber-800">
                {leaseActive
                  ? `Another execution owns this run until ${new Date(report.executionLeaseUntil!).toLocaleString()}.`
                  : "The execution lease expired; a confirmed resume will reclaim it safely."}
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Review selected students and exceptions</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Inactive classes/grades, invalid assignments, existing placements and missing records remain visible in this snapshot.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <form onSubmit={submitCandidateSearch} className="flex gap-2">
                  <label className="sr-only" htmlFor="candidate-search">Search candidates</label>
                  <input
                    id="candidate-search"
                    value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                    placeholder="Search name or admission number"
                    className="min-h-10 min-w-52 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                  <button type="submit" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm">
                    <Search size={15} aria-hidden="true" />
                    Search
                  </button>
                </form>
                <select
                  value={candidateStatus}
                  onChange={(event) => void updateStatusFilter(event.target.value)}
                  className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  aria-label="Filter by processing status"
                >
                  {["ALL", "PENDING", "CREATED", "SKIPPED", "EXCEPTION"].map((item) => (
                    <option key={item} value={item}>{statusLabel(item)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void refreshReport()}
                  disabled={busy}
                  className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm font-semibold disabled:opacity-50"
                >
                  Refresh
                </button>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-[900px] w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-3">Student</th>
                    <th className="px-3 py-3">Class</th>
                    <th className="px-3 py-3">Grade</th>
                    <th className="px-3 py-3">Eligibility</th>
                    <th className="px-3 py-3">Processing</th>
                    <th className="px-3 py-3">Exception reason</th>
                    <th className="px-3 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {candidatePage?.candidates.map((candidate) => (
                    <tr key={candidate.studentId} className="align-top">
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-900">{candidate.studentName}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {candidate.admissionNumber ?? candidate.studentId}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        {candidate.className ?? "Missing class"}
                        {candidate.classIsActive === false && <span className="ml-1 text-xs text-amber-700">(inactive)</span>}
                      </td>
                      <td className="px-3 py-3">
                        {candidate.gradeName ?? "Missing grade"}
                        {candidate.gradeIsActive === false && <span className="ml-1 text-xs text-amber-700">(inactive)</span>}
                      </td>
                      <td className="px-3 py-3">{statusLabel(candidate.eligibilityStatus)}</td>
                      <td className="px-3 py-3">{statusLabel(candidate.processingStatus)}</td>
                      <td className="max-w-xs whitespace-normal px-3 py-3 text-xs text-slate-600">
                        {candidate.exceptionReason ?? "—"}
                      </td>
                      <td className="px-3 py-3">
                        {candidate.processingStatus === "EXCEPTION" && (
                          <button
                            type="button"
                            onClick={() => void revalidateCandidate(candidate.studentId)}
                            disabled={busy || !sameActiveRun || report.status === "RUNNING"}
                            className="rounded-md border border-sky-200 px-2.5 py-1.5 text-xs font-semibold text-sky-800 disabled:opacity-50"
                          >
                            Revalidate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(!candidatePage || candidatePage.candidates.length === 0) && (
                    <tr>
                      <td colSpan={7} className="px-3 py-10 text-center text-sm text-slate-500">
                        {candidatePage?.summary.selected === 0
                          ? "No approved students are available in this snapshot. Prepare a fresh snapshot after student approvals."
                          : "No candidates match this filter."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span>{candidatePage?.total ?? 0} selected · page {candidatePage?.page ?? 1} of {candidatePage?.totalPages ?? 1}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={busy || !candidatePage || candidatePage.page <= 1}
                  onClick={() => candidatePage && void refreshCandidates(report.runId, candidatePage.page - 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 disabled:opacity-40"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={busy || !candidatePage || candidatePage.page >= candidatePage.totalPages}
                  onClick={() => candidatePage && void refreshCandidates(report.runId, candidatePage.page + 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 disabled:opacity-40"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Confirm placement creation</h2>
              <p className="mt-1 text-sm text-slate-500">
                Eligible means approved student, valid class/grade assignment, active class/grade, and no existing current placement. Existing records are never overwritten.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void startOrResume()}
              disabled={
                busy ||
                !sameActiveRun ||
                report.pending === 0 ||
                leaseActive ||
                report.status === "COMPLETED"
              }
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {report.status === "COMPLETED" ? <CheckCircle2 size={16} /> : report.status === "RUNNING" ? <Clock3 size={16} /> : <Play size={16} />}
              {busy ? "Processing..." : report.status === "FAILED" || (report.status === "RUNNING" && !leaseActive) ? "Resume baseline" : "Create placements"}
            </button>
          </section>
          {Boolean(candidatePage?.summary.staleAssignments) && (
            <section className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-amber-900">
                {candidatePage?.summary.staleAssignments} candidate assignment(s) changed after preview. They were not placed. Review current assignments, then use &quot;Prepare fresh snapshot&quot; to create a new operation while retaining this run in history.
              </p>
            </section>
          )}
        </>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Baseline operation history</h2>
        <p className="mt-1 text-sm text-slate-500">Recent operations retain their session, selection method, Admin, effective date and processing counts.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-[800px] w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2 pr-3">Session</th>
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 pr-3">Admin</th>
                <th className="py-2 pr-3">Effective date</th>
                <th className="py-2 pr-3">Created</th>
                <th className="py-2 pr-3">Status / summary</th>
                <th className="py-2">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {management.runs.map((run) => (
                <tr key={run.id}>
                  <td className="py-3 pr-3">{run.sessionName}</td>
                  <td className="py-3 pr-3">{methodLabels[run.method as Method] ?? run.method}</td>
                  <td className="py-3 pr-3">{run.adminName}</td>
                  <td className="py-3 pr-3">{run.cutoverDate}</td>
                  <td className="py-3 pr-3">{new Date(run.createdAt).toLocaleString()}</td>
                  <td className="py-3 pr-3">
                    {run.eligibleCount === 0
                      ? "No candidates found"
                      : `${statusLabel(run.status)} · ${run.eligibleCount} selected`}
                    {" · "}{run.failedBatchCount} failed batches
                  </td>
                  <td className="py-3">
                    <button
                      type="button"
                      onClick={() => void selectRun(run.id)}
                      disabled={busy}
                      className="font-semibold text-sky-700 hover:text-sky-900 disabled:opacity-50"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
              {management.runs.length === 0 && (
                <tr><td colSpan={7} className="py-8 text-center text-slate-500">No baseline operations yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
