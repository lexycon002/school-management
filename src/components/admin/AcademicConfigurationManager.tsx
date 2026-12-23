"use client";

import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Plus,
  Save,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { toast } from "react-toastify";
import ConfirmationDialog from "@/components/ConfirmationDialog";
import {
  activateAcademicSession,
  activateAcademicTerm,
  createAcademicSession,
  createAcademicTerm,
  updateAcademicSession,
  updateAcademicTermDates,
} from "@/lib/academicConfigurationActions";

type TermName = "FIRST_TERM" | "SECOND_TERM" | "THIRD_TERM";
type TermKey = "firstTerm" | "secondTerm" | "thirdTerm";

type AcademicTermView = {
  id: string;
  name: TermName;
  startDate: string;
  endDate: string;
  isActive: boolean;
};

type AcademicSessionView = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  terms: AcademicTermView[];
};

type ActionResult = {
  success: boolean;
  error?: string;
};

const terms: {
  key: TermKey;
  name: TermName;
  label: string;
  startField: string;
  endField: string;
}[] = [
  {
    key: "firstTerm",
    name: "FIRST_TERM",
    label: "First Term",
    startField: "firstTermStartDate",
    endField: "firstTermEndDate",
  },
  {
    key: "secondTerm",
    name: "SECOND_TERM",
    label: "Second Term",
    startField: "secondTermStartDate",
    endField: "secondTermEndDate",
  },
  {
    key: "thirdTerm",
    name: "THIRD_TERM",
    label: "Third Term",
    startField: "thirdTermStartDate",
    endField: "thirdTermEndDate",
  },
];

const termLabels: Record<TermName, string> = {
  FIRST_TERM: "First Term",
  SECOND_TERM: "Second Term",
  THIRD_TERM: "Third Term",
};

function formValue(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

function StatusBadge({
  active,
  activeLabel,
  inactiveLabel = "Inactive",
}: {
  active: boolean;
  activeLabel: string;
  inactiveLabel?: string;
}) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
        active
          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
          : "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
      ].join(" ")}
    >
      {active ? <CheckCircle2 size={13} aria-hidden="true" /> : <Clock3 size={13} aria-hidden="true" />}
      {active ? activeLabel : inactiveLabel}
    </span>
  );
}

function DateField({
  id,
  name,
  label,
  value,
  required = true,
  min,
  max,
}: {
  id: string;
  name: string;
  label: string;
  value?: string;
  required?: boolean;
  min?: string;
  max?: string;
}) {
  return (
    <label htmlFor={id} className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <input
        id={id}
        name={name}
        type="date"
        defaultValue={value}
        required={required}
        min={min}
        max={max}
        className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
      />
    </label>
  );
}

export default function AcademicConfigurationManager({
  sessions,
}: {
  sessions: AcademicSessionView[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activationConfirmation, setActivationConfirmation] = useState<{
    title: string;
    description: ReactNode;
    confirmLabel: string;
    successMessage: string;
    action: () => Promise<ActionResult>;
  } | null>(null);
  const activeSession = sessions.find((session) => session.isActive);
  const activeTerm = activeSession?.terms.find((term) => term.isActive);

  const runAction = (
    action: () => Promise<ActionResult>,
    successMessage: string,
    afterSuccess?: () => void
  ) => {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.success) {
          toast.error(result.error ?? "The academic configuration could not be saved.");
          return;
        }

        toast.success(successMessage);
        afterSuccess?.();
        router.refresh();
      } catch {
        toast.error("The academic configuration could not be saved. Please try again.");
      }
    });
  };

  const submitNewSession = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    runAction(
      () =>
        createAcademicSession({
          name: formValue(form, "name"),
          startDate: formValue(form, "startDate"),
          endDate: formValue(form, "endDate"),
        }),
      "Academic session created. Configure terms whenever you are ready.",
      () => formElement.reset()
    );
  };

  const submitNewTerm = (
    event: FormEvent<HTMLFormElement>,
    sessionId: string,
    name: TermName
  ) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    runAction(
      () =>
        createAcademicTerm({
          sessionId,
          name,
          startDate: formValue(form, "startDate"),
          endDate: formValue(form, "endDate"),
        }),
      `${termLabels[name]} created.`
    );
  };

  const submitSessionUpdate = (
    event: FormEvent<HTMLFormElement>,
    sessionId: string
  ) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    runAction(
      () =>
        updateAcademicSession({
          id: sessionId,
          name: formValue(form, "name"),
          startDate: formValue(form, "startDate"),
          endDate: formValue(form, "endDate"),
        }),
      "Academic session updated."
    );
  };

  const submitTermUpdate = (
    event: FormEvent<HTMLFormElement>,
    termId: string
  ) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    runAction(
      () =>
        updateAcademicTermDates({
          id: termId,
          startDate: formValue(form, "startDate"),
          endDate: formValue(form, "endDate"),
        }),
      "Term dates updated."
    );
  };

  const requestSessionActivation = (session: AcademicSessionView) => {
    setActivationConfirmation({
      title: `Switch the active academic session to ${session.name}?`,
      description: (
        <p>
          The current active term will be deactivated. No term in the selected
          session will be activated.
        </p>
      ),
      confirmLabel: "Switch session",
      successMessage: `${session.name} is now the active session.`,
      action: () => activateAcademicSession(session.id),
    });
  };

  const requestTermActivation = (
    session: AcademicSessionView,
    term: AcademicTermView
  ) => {
    setActivationConfirmation({
      title: `Activate ${termLabels[term.name]} for ${session.name}?`,
      description: (
        <p>The currently active term will be deactivated.</p>
      ),
      confirmLabel: "Activate term",
      successMessage: `${termLabels[term.name]} is now active.`,
      action: () => activateAcademicTerm(term.id),
    });
  };

  const confirmActivation = async () => {
    if (!activationConfirmation) return false;
    try {
      const result = await activationConfirmation.action();
      if (!result.success) {
        toast.error(result.error ?? "The academic configuration could not be saved.");
        return false;
      }

      toast.success(activationConfirmation.successMessage);
      router.refresh();
      return true;
    } catch {
      toast.error("The academic configuration could not be saved. Please try again.");
      return false;
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <ConfirmationDialog
        open={activationConfirmation !== null}
        title={activationConfirmation?.title ?? ""}
        description={activationConfirmation?.description ?? ""}
        confirmLabel={activationConfirmation?.confirmLabel ?? "Confirm"}
        onCancel={() => setActivationConfirmation(null)}
        onConfirm={confirmActivation}
      />
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-sky-700">Academics</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Academic Configuration
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Manage school years, term dates and the currently active academic
            period.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/dashboard/admin/assessment-grading"
            className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm font-semibold text-sky-800 shadow-sm hover:bg-sky-50"
          >
            Configure assessment grading
          </Link>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <CalendarDays size={17} aria-hidden="true" />
            <span>{sessions.length} {sessions.length === 1 ? "session" : "sessions"}</span>
          </div>
        </div>
      </header>

      <section
        aria-label="Active academic period"
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Active session
          </p>
          <p className="mt-2 text-xl font-semibold text-slate-900">
            {activeSession?.name ?? "No active session"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {activeSession
              ? `${activeSession.startDate} – ${activeSession.endDate}`
              : "Activate a session to set the current school year."}
          </p>
        </div>
        <div className="rounded-2xl border border-teal-100 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Active term
          </p>
          <p className="mt-2 text-xl font-semibold text-slate-900">
            {activeTerm ? termLabels[activeTerm.name] : "No active term"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {activeTerm && activeSession
              ? `${activeSession.name} · ${activeTerm.startDate} – ${activeTerm.endDate}`
              : "Select a term after activating a session."}
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <Plus size={20} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Create academic session
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Enter the school-year dates. Terms can be configured separately
              after the session is created.
            </p>
          </div>
        </div>

        <form onSubmit={submitNewSession} className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <label htmlFor="new-session-name" className="flex flex-col gap-1.5 md:col-span-1">
              <span className="text-xs font-medium text-slate-600">Session name</span>
              <input
                id="new-session-name"
                name="name"
                type="text"
                placeholder="2026/2027"
                maxLength={64}
                required
                className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </label>
            <DateField id="new-session-start" name="startDate" label="Session starts" />
            <DateField id="new-session-end" name="endDate" label="Session ends" />
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              New sessions start inactive. Activating a session is a separate
              confirmed action.
            </p>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60"
            >
              <Plus size={16} aria-hidden="true" />
              {isPending ? "Saving..." : "Create session"}
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="sessions-heading" className="space-y-4">
        <div>
          <h2 id="sessions-heading" className="text-lg font-semibold text-slate-900">
            Academic sessions
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Review session history, edit dates and manage active periods.
          </p>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <CalendarDays className="mx-auto text-slate-400" size={28} aria-hidden="true" />
            <p className="mt-3 font-semibold text-slate-800">No academic sessions yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Create a session above. You can configure its terms afterward.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {sessions.map((session) => (
              <article
                key={session.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-lg font-semibold text-slate-900">{session.name}</h3>
                    <StatusBadge active={session.isActive} activeLabel="Active session" />
                  </div>
                  {!session.isActive && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => requestSessionActivation(session)}
                      className="inline-flex min-h-9 items-center justify-center rounded-lg border border-sky-200 px-3 py-2 text-sm font-semibold text-sky-800 transition hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-50"
                    >
                      Activate session
                    </button>
                  )}
                </div>

                <div className="space-y-5 p-5">
                  <form
                    key={`${session.id}-${session.name}-${session.startDate}-${session.endDate}`}
                    onSubmit={(event) => submitSessionUpdate(event, session.id)}
                    className="grid gap-3 md:grid-cols-[minmax(12rem,1fr)_repeat(2,minmax(9rem,0.7fr))_auto] md:items-end"
                  >
                    <label className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-xs font-medium text-slate-600">Session name</span>
                      <input
                        name="name"
                        type="text"
                        defaultValue={session.name}
                        maxLength={64}
                        required
                        className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                      />
                    </label>
                    <DateField
                      id={`session-${session.id}-start`}
                      name="startDate"
                      label="Starts"
                      value={session.startDate}
                    />
                    <DateField
                      id={`session-${session.id}-end`}
                      name="endDate"
                      label="Ends"
                      value={session.endDate}
                    />
                    <button
                      type="submit"
                      disabled={isPending}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-50"
                    >
                      <Save size={15} aria-hidden="true" />
                      Save
                    </button>
                  </form>

                  <div className="grid gap-3 xl:grid-cols-3">
                    {terms.map((termDefinition) => {
                      const term = session.terms.find(
                        (candidate) => candidate.name === termDefinition.name
                      );

                      if (!term) {
                        return (
                          <div
                            key={termDefinition.name}
                            className="rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-4"
                          >
                            <h4 className="font-semibold text-slate-800">
                              Add {termDefinition.label}
                            </h4>
                            <p className="mt-1 text-xs text-amber-800">
                              Choose dates within {session.name}. This term will
                              remain inactive until explicitly activated.
                            </p>
                            <form
                              onSubmit={(event) =>
                                submitNewTerm(
                                  event,
                                  session.id,
                                  termDefinition.name
                                )
                              }
                              className="mt-3 space-y-3"
                            >
                              <div className="grid grid-cols-2 gap-3">
                                <DateField
                                  id={`new-term-${session.id}-${termDefinition.name}-start`}
                                  name="startDate"
                                  label="Starts"
                                  min={session.startDate}
                                  max={session.endDate}
                                />
                                <DateField
                                  id={`new-term-${session.id}-${termDefinition.name}-end`}
                                  name="endDate"
                                  label="Ends"
                                  min={session.startDate}
                                  max={session.endDate}
                                />
                              </div>
                              <button
                                type="submit"
                                disabled={isPending}
                                className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 disabled:opacity-50"
                              >
                                <Plus size={14} aria-hidden="true" />
                                Add {termDefinition.label}
                              </button>
                            </form>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={term.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                        >
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <h4 className="font-semibold text-slate-800">
                              {termDefinition.label}
                            </h4>
                            <StatusBadge active={term.isActive} activeLabel="Active term" />
                          </div>
                          <form
                            onSubmit={(event) => submitTermUpdate(event, term.id)}
                            className="space-y-3"
                          >
                            <div className="grid grid-cols-2 gap-3">
                              <DateField
                                id={`term-${term.id}-start`}
                                name="startDate"
                                label="Starts"
                                value={term.startDate}
                              />
                              <DateField
                                id={`term-${term.id}-end`}
                                name="endDate"
                                label="Ends"
                                value={term.endDate}
                              />
                            </div>
                            <div className="flex flex-col gap-2 sm:flex-row">
                              <button
                                type="submit"
                                disabled={isPending}
                                className="inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-50"
                              >
                                <Save size={14} aria-hidden="true" />
                                Save dates
                              </button>
                              {!term.isActive && (
                                <button
                                  type="button"
                                  disabled={isPending || !session.isActive}
                                  onClick={() => requestTermActivation(session, term)}
                                  title={
                                    session.isActive
                                      ? undefined
                                      : "Activate this session before selecting a term."
                                  }
                                  className="inline-flex min-h-9 flex-1 items-center justify-center rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  Activate term
                                </button>
                              )}
                            </div>
                          </form>
                          {!session.isActive && (
                            <p className="mt-2 text-xs text-slate-500">
                              Activate this session before selecting a term.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
