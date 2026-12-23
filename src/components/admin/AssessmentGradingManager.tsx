"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { toast } from "react-toastify";
import ConfirmationDialog from "@/components/ConfirmationDialog";
import {
  assignGradingScaleToSession,
  createAssessmentGradeBand,
  createAssessmentGradingScale,
  deleteAssessmentGradeBand,
  setAssessmentGradingScaleActive,
  updateAssessmentGradeBand,
  updateAssessmentGradingScale,
} from "@/lib/assessmentGradingActions";
import {
  validateGradingBands,
  type AssessmentGradeBandInput,
} from "@/lib/assessmentGradingRules";

export type GradingScaleView = {
  id: string;
  name: string;
  maximumScore: number;
  isActive: boolean;
  _count: { results: number };
  bands: Array<AssessmentGradeBandInput & { resultCount: number }>;
};

export type GradingSessionView = {
  id: string;
  name: string;
  gradingScaleId: string | null;
};

type ActionResult = { success: boolean; error?: string };

const interpretationOptions = [
  "Excellent",
  "Very Good",
  "Good",
  "Credit",
  "Pass",
  "Fail",
  "Satisfactory",
  "Needs Improvement",
  "Meets Expectations",
  "Below Expectations",
];
const customInterpretationValue = "__custom__";

function useActionFeedback() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const run = (
    action: () => Promise<ActionResult>,
    successMessage: string
  ): Promise<boolean> =>
    new Promise((resolve) => startTransition(async () => {
      try {
        const result = await action();
        if (!result.success) {
          toast.error(result.error ?? "The grading change could not be saved.");
          resolve(false);
          return;
        }
        toast.success(successMessage);
        router.refresh();
        resolve(true);
      } catch {
        toast.error("The grading change could not be saved. Please try again.");
        resolve(false);
      }
    }));

  return { isPending, run };
}

function CreateScaleForm() {
  const { isPending, run } = useActionFeedback();
  const [error, setError] = useState("");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    run(
      async () => {
        const result = await createAssessmentGradingScale({
          name: form.get("name"),
          maximumScore: form.get("maximumScore"),
        });
        if (!result.success) {
          setError(result.error ?? "The scale could not be created.");
        }
        return result;
      },
      "Grading scale created as an inactive draft."
    );
    event.currentTarget.reset();
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Create a grading scale</h2>
      <p className="mt-1 text-sm text-slate-600">
        Start with a blank scale. Add bands and validate the full score range before activation.
      </p>
      <form
        onSubmit={submit}
        className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[2fr_1fr_auto]"
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
          Scale name
          <input
            name="name"
            required
            maxLength={100}
            placeholder="e.g. Nigerian Secondary School Grading System"
            disabled={isPending}
            className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-100"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
          Scoring maximum
          <input
            name="maximumScore"
            type="number"
            min={1}
            max={99999}
            step={1}
            defaultValue={100}
            required
            disabled={isPending}
            className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-100"
          />
        </label>
        <button
          type="submit"
          disabled={isPending}
          className="self-end rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
        >
          {isPending ? "Creating..." : "Create scale"}
        </button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}

function SessionScaleAssignment({
  session,
  scales,
}: {
  session: GradingSessionView;
  scales: GradingScaleView[];
}) {
  const { isPending, run } = useActionFeedback();
  const [selectedScaleId, setSelectedScaleId] = useState(
    session.gradingScaleId ?? ""
  );
  useEffect(() => {
    setSelectedScaleId(session.gradingScaleId ?? "");
  }, [session.gradingScaleId]);

  const options = scales.filter(
    (scale) => scale.isActive || scale.id === session.gradingScaleId
  );

  return (
    <form
      className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_2fr_auto]"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            assignGradingScaleToSession({
              sessionId: session.id,
              gradingScaleId: selectedScaleId,
            }),
          "Academic session grading scale updated."
        );
      }}
    >
      <div>
        <p className="text-sm font-semibold text-slate-800">{session.name}</p>
        <p className="text-xs text-slate-500">Academic session</p>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
        Assessment grading scale
        <select
          value={selectedScaleId}
          onChange={(event) => setSelectedScaleId(event.target.value)}
          disabled={isPending}
          className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-100"
        >
          <option value="">No scale assigned</option>
          {options.map((scale) => (
            <option key={scale.id} value={scale.id}>
              {scale.name}{scale.isActive ? "" : " (inactive)"}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={isPending || selectedScaleId === (session.gradingScaleId ?? "")}
        className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        {isPending ? "Saving..." : "Assign"}
      </button>
    </form>
  );
}

function GradeBandEditor({
  scale,
  band,
}: {
  scale: GradingScaleView;
  band?: GradingScaleView["bands"][number];
}) {
  const { isPending, run } = useActionFeedback();
  const [error, setError] = useState("");
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const existingInterpretation = band?.interpretation ?? "";
  const hasPresetInterpretation = interpretationOptions.includes(existingInterpretation);
  const [interpretationChoice, setInterpretationChoice] = useState(
    !existingInterpretation || hasPresetInterpretation
      ? existingInterpretation
      : customInterpretationValue
  );
  const [customInterpretation, setCustomInterpretation] = useState(
    hasPresetInterpretation ? "" : existingInterpretation
  );
  const usedByResults = (band?.resultCount ?? 0) > 0;
  const disabled = isPending || usedByResults;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const interpretation =
      interpretationChoice === customInterpretationValue
        ? customInterpretation
        : interpretationChoice;
    const input = {
      ...(band ? { id: band.id } : {}),
      gradingScaleId: scale.id,
      minimumScore: form.get("minimumScore"),
      maximumScore: form.get("maximumScore"),
      code: form.get("code"),
      interpretation,
    };
    setError("");
    run(
      async () => {
        const result = band
          ? await updateAssessmentGradeBand(input)
          : await createAssessmentGradeBand(input);
        if (!result.success) {
          setError(result.error ?? "The grade band could not be saved.");
        }
        return result;
      },
      band ? "Grade band updated." : "Grade band added."
    );
  };

  const remove = () => {
    if (band) setDeleteConfirmationOpen(true);
  };

  return (
    <form
      onSubmit={submit}
      className="grid grid-cols-1 items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 xl:grid-cols-[0.8fr_0.8fr_0.8fr_1.2fr_1fr_auto]"
    >
      <ConfirmationDialog
        open={deleteConfirmationOpen}
        title={`Delete grade band ${band?.code ?? ""}?`}
        description={
          <p>
            This will permanently delete the unused grade band. This action
            cannot be undone.
          </p>
        }
        confirmLabel="Delete grade band"
        confirmVariant="danger"
        onCancel={() => setDeleteConfirmationOpen(false)}
        onConfirm={async () =>
          band
            ? run(
                () => deleteAssessmentGradeBand(band.id),
                "Unused grade band deleted."
              )
            : false
        }
      />
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
        Minimum score
        <input
          name="minimumScore"
          type="number"
          min={0}
          max={scale.maximumScore}
          step={0.001}
          defaultValue={band?.minimumScore ?? ""}
          required
          disabled={disabled}
          className="min-h-9 rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
        Maximum score
        <input
          name="maximumScore"
          type="number"
          min={0}
          max={scale.maximumScore}
          step={0.001}
          defaultValue={band?.maximumScore ?? ""}
          required
          disabled={disabled}
          className="min-h-9 rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
        Grade code
        <input
          name="code"
          maxLength={24}
          defaultValue={band?.code ?? ""}
          required
          disabled={disabled}
          placeholder="e.g. A1"
          className="min-h-9 rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
        Interpretation
        <select
          value={interpretationChoice}
          onChange={(event) => setInterpretationChoice(event.target.value)}
          disabled={disabled}
          className="min-h-9 rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
        >
          <option value="">Select interpretation</option>
          {interpretationOptions.map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
          <option value={customInterpretationValue}>Custom...</option>
        </select>
      </label>
      {interpretationChoice === customInterpretationValue ? (
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          Custom interpretation
          <input
            value={customInterpretation}
            onChange={(event) => setCustomInterpretation(event.target.value)}
            maxLength={120}
            required
            disabled={disabled}
            className="min-h-9 rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
          />
        </label>
      ) : (
        <span className="hidden xl:block" aria-hidden="true" />
      )}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={disabled || !interpretationChoice || (
            interpretationChoice === customInterpretationValue &&
            !customInterpretation.trim()
          )}
          className="rounded-md bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
        >
          {isPending ? "Saving..." : band ? "Save" : "Add band"}
        </button>
        {band && (
          <button
            type="button"
            onClick={remove}
            disabled={disabled}
            className="rounded-md border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            Delete
          </button>
        )}
      </div>
      {usedByResults && (
        <p className="text-xs text-amber-800 sm:col-span-2 xl:col-span-6">
          This band is referenced by published results and is locked to preserve their history.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700 sm:col-span-2 xl:col-span-6">
          {error}
        </p>
      )}
    </form>
  );
}

function ScaleCard({ scale }: { scale: GradingScaleView }) {
  const { isPending, run } = useActionFeedback();
  const [error, setError] = useState("");
  const [pendingScaleStatus, setPendingScaleStatus] = useState<boolean | null>(null);
  const validation = useMemo(
    () =>
      validateGradingBands(
        scale.bands,
        scale.maximumScore,
        true
      ),
    [scale.bands, scale.maximumScore]
  );

  const saveScale = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    run(
      async () => {
        const result = await updateAssessmentGradingScale({
          id: scale.id,
          name: form.get("scaleName"),
          maximumScore: form.get("maximumScore"),
        });
        if (!result.success) {
          setError(result.error ?? "The scale could not be updated.");
        }
        return result;
      },
      "Grading scale updated."
    );
  };

  const toggleScale = () => {
    setPendingScaleStatus(!scale.isActive);
  };

  return (
    <article className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <ConfirmationDialog
        open={pendingScaleStatus !== null}
        title={`${pendingScaleStatus ? "Activate" : "Deactivate"} ${scale.name}?`}
        description={
          <p>
            {pendingScaleStatus
              ? "Activating this scale makes it available for assessment grading."
              : "Deactivating this scale prevents it from being selected for new assessment grading."}
          </p>
        }
        confirmLabel={pendingScaleStatus ? "Activate scale" : "Deactivate scale"}
        onCancel={() => setPendingScaleStatus(null)}
        onConfirm={async () =>
          pendingScaleStatus === null
            ? false
            : run(
                () =>
                  setAssessmentGradingScaleActive({
                    id: scale.id,
                    isActive: pendingScaleStatus,
                  }),
                `Grading scale ${pendingScaleStatus ? "activated" : "deactivated"}.`
              )
        }
      />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{scale.name}</h2>
          <p className="mt-1 text-sm text-slate-600">
            Maximum score: {scale.maximumScore} · {scale.bands.length} grade bands ·{" "}
            {scale._count.results} published results
          </p>
        </div>
        <span
          className={[
            "rounded-full px-3 py-1 text-xs font-semibold",
            scale.isActive
              ? "bg-emerald-50 text-emerald-700"
              : "bg-slate-100 text-slate-600",
          ].join(" ")}
        >
          {scale.isActive ? "Active" : "Inactive draft"}
        </span>
      </header>

      <form
        onSubmit={saveScale}
        className="grid grid-cols-1 items-end gap-3 md:grid-cols-[2fr_1fr_auto]"
      >
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          Scale name
          <input
            name="scaleName"
            defaultValue={scale.name}
            required
            maxLength={100}
            disabled={isPending}
            className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
          Scoring maximum
          <input
            name="maximumScore"
            type="number"
            min={1}
            max={99999}
            step={1}
            defaultValue={scale.maximumScore}
            required
            disabled={isPending}
            className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Save scale
        </button>
        <button
          type="button"
          onClick={toggleScale}
          disabled={isPending}
          className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50 md:col-span-3 md:justify-self-start"
        >
          {isPending ? "Saving..." : scale.isActive ? "Deactivate scale" : "Activate scale"}
        </button>
      </form>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p
        role="status"
        className={[
          "rounded-lg p-3 text-sm",
          validation.valid
            ? "bg-emerald-50 text-emerald-800"
            : "bg-amber-50 text-amber-900",
        ].join(" ")}
      >
        {validation.valid
          ? "This scale covers the configured scoring range and can be activated."
          : validation.error}
      </p>

      <section className="space-y-3">
        <div>
          <h3 className="font-semibold text-slate-800">Current grading-scale preview</h3>
          <p className="text-xs text-slate-500">
            Ranges are inclusive. Decimal boundaries are supported to three places; saved Result scores remain whole numbers.
          </p>
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Minimum</th>
                <th className="px-3 py-2">Maximum</th>
                <th className="px-3 py-2">Grade</th>
                <th className="px-3 py-2">Interpretation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scale.bands.map((band) => (
                <tr key={band.id}>
                  <td className="px-3 py-2">{band.minimumScore}</td>
                  <td className="px-3 py-2">{band.maximumScore}</td>
                  <td className="px-3 py-2 font-semibold">{band.code}</td>
                  <td className="px-3 py-2">{band.interpretation}</td>
                </tr>
              ))}
              {scale.bands.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-5 text-center text-slate-500">
                    No bands yet. Add the first band below.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <h3 className="pt-2 font-semibold text-slate-800">Edit grade bands</h3>
        {scale.bands.map((band) => (
          <GradeBandEditor key={band.id} scale={scale} band={band} />
        ))}
        <GradeBandEditor scale={scale} />
      </section>
    </article>
  );
}

export default function AssessmentGradingManager({
  scales,
  sessions,
}: {
  scales: GradingScaleView[];
  sessions: GradingSessionView[];
}) {
  const activeScales = scales.filter((scale) => scale.isActive);

  return (
    <main className="m-4 flex-1 space-y-5 rounded-xl bg-slate-50 p-4 sm:p-6">
      <header>
        <p className="text-sm font-medium text-sky-700">Academic configuration</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Assessment grading configuration
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Configure school-owned grading scales independently of Grade Levels and Class Sections.
          Results save their applied scale, grade code, and interpretation as historical snapshots.
        </p>
      </header>

      <CreateScaleForm />

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Assign scales to academic sessions
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Only active, complete scales can be assigned. Existing result snapshots are not changed when a session assignment changes.
          </p>
        </div>
        {sessions.length ? (
          <div className="divide-y divide-slate-100">
            {sessions.map((session) => (
              <div key={session.id} className="py-3 first:pt-0 last:pb-0">
                <SessionScaleAssignment session={session} scales={scales} />
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
            Create an academic session before assigning a grading scale.
          </p>
        )}
        {activeScales.length === 0 && scales.length > 0 && (
          <p className="text-sm text-amber-800">
            No active scales are available. Complete and activate a scale before assigning one.
          </p>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Grading scales</h2>
          <p className="mt-1 text-sm text-slate-600">
            Changes to a band used by a published result are blocked. Use a new scale for a revised historical policy.
          </p>
        </div>
        {scales.length ? (
          <div className="space-y-4">
            {scales.map((scale) => (
              <ScaleCard key={scale.id} scale={scale} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No grading scales are configured. Create one above; no example scale is inserted automatically.
          </p>
        )}
      </section>
    </main>
  );
}
