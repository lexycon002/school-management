import { Clock3, WalletCards } from "lucide-react";

export function RecentActivityPlaceholder() {
  return (
    <section
      aria-labelledby="recent-activity-heading"
      className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Clock3 aria-hidden="true" size={20} />
        </span>
        <div>
          <h2 id="recent-activity-heading" className="text-lg font-semibold text-slate-900">
            Recent activity
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            An activity history is not available yet.
          </p>
        </div>
      </div>
      <p className="mt-5 flex-1 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm leading-6 text-slate-500">
        No audit or activity data source exists in the current schema. This panel is
        intentionally empty until genuine activity records are available.
      </p>
    </section>
  );
}

export function FinanceModulePlaceholder() {
  return (
    <section
      aria-labelledby="finance-module-heading"
      className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <WalletCards aria-hidden="true" size={20} />
        </span>
        <div>
          <h2 id="finance-module-heading" className="text-lg font-semibold text-slate-900">
            Fees and Finance
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Finance management is not connected yet.
          </p>
        </div>
      </div>
      <p className="mt-5 flex-1 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm leading-6 text-slate-500">
        The previous chart contained sample values. No fees, invoices, or payment
        records are shown until a real finance data source is implemented.
      </p>
    </section>
  );
}
