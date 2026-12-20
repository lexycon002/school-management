export default function AcademicConfigurationLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-pulse space-y-6 p-4 sm:p-6 lg:p-8"
    >
      <span className="sr-only">Loading academic configuration...</span>
      <div className="h-8 w-64 rounded-lg bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-28 rounded-2xl bg-white shadow-sm" />
        <div className="h-28 rounded-2xl bg-white shadow-sm" />
      </div>
      <div className="h-72 rounded-2xl bg-white shadow-sm" />
      <div className="h-56 rounded-2xl bg-white shadow-sm" />
    </div>
  );
}
