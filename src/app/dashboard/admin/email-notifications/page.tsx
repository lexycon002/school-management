import { EmailNotificationStatus, EmailNotificationType, UserRole } from "@prisma/client";
import { redirect } from "next/navigation";
import { getActiveAccount } from "@/lib/authorization";
import {
  cancelPendingEmail,
  retryFailedEmail,
} from "@/lib/email/emailManagementActions";
import {
  getEmailNotificationManagementData,
  parseEmailNotificationFilters,
} from "@/lib/email/emailManagementService";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function dateLabel(value: Date | null): string {
  return value ? value.toLocaleString() : "—";
}

function pageHref(
  page: number,
  filters: ReturnType<typeof parseEmailNotificationFilters>
): string {
  const query = new URLSearchParams();
  query.set("page", String(page));
  if (filters.recipient) query.set("recipient", filters.recipient);
  if (filters.status) query.set("status", filters.status);
  if (filters.type) query.set("type", filters.type);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  return `/dashboard/admin/email-notifications?${query.toString()}`;
}

export default async function EmailNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const account = await getActiveAccount();
  if (!account) {
    redirect("/sign-in");
  }
  if (account.role !== UserRole.ADMIN) {
    redirect(`/dashboard/${account.role.toLowerCase()}`);
  }

  const params = await searchParams;
  const filters = parseEmailNotificationFilters({
    page: firstValue(params.page),
    recipient: firstValue(params.recipient),
    status: firstValue(params.status),
    type: firstValue(params.type),
    from: firstValue(params.from),
    to: firstValue(params.to),
  });
  const data = await getEmailNotificationManagementData(filters);

  return (
    <main className="space-y-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Email notifications</h1>
        <p className="mt-1 text-sm text-slate-600">
          Brevo acceptance confirms provider receipt, not final inbox delivery.
        </p>
      </header>

      <section aria-label="Notification totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Total", data.total],
          ["Pending", data.counts[EmailNotificationStatus.PENDING]],
          ["Processing", data.counts[EmailNotificationStatus.PROCESSING]],
          ["Accepted by Brevo", data.counts[EmailNotificationStatus.ACCEPTED]],
          ["Failed", data.counts[EmailNotificationStatus.FAILED]],
        ].map(([label, count]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{count}</p>
          </div>
        ))}
      </section>

      <form method="get" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-6">
        <label className="flex flex-col gap-1 text-sm">
          Recipient email
          <input name="recipient" defaultValue={filters.recipient} maxLength={160} className="rounded border border-slate-300 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Status
          <select name="status" defaultValue={filters.status} className="rounded border border-slate-300 px-3 py-2">
            <option value="">All statuses</option>
            {Object.values(EmailNotificationStatus).map((status) => <option key={status}>{status}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Type
          <select name="type" defaultValue={filters.type} className="rounded border border-slate-300 px-3 py-2">
            <option value="">All types</option>
            {Object.values(EmailNotificationType).map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          From
          <input name="from" type="date" defaultValue={filters.from} className="rounded border border-slate-300 px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          To
          <input name="to" type="date" defaultValue={filters.to} className="rounded border border-slate-300 px-3 py-2" />
        </label>
        <div className="flex items-end gap-2">
          <button className="rounded bg-sky-700 px-4 py-2 font-medium text-white hover:bg-sky-800">Filter</button>
          <a href="/dashboard/admin/email-notifications" className="rounded border border-slate-300 px-4 py-2">Clear</a>
        </div>
      </form>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Recipient / subject</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Attempts</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Actions / details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.map((notification) => (
                <tr key={notification.id} className="align-top">
                  <td className="px-4 py-4">
                    <p className="font-medium text-slate-900">{notification.recipientName || "—"}</p>
                    <p className="text-slate-600">{notification.recipientEmail}</p>
                    <p className="mt-1 text-slate-800">{notification.subject}</p>
                  </td>
                  <td className="px-4 py-4">{notification.notificationType}</td>
                  <td className="px-4 py-4">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium">{notification.status}</span>
                    {notification.status === EmailNotificationStatus.FAILED &&
                      notification.isRetryable &&
                      !notification.nextRetryAt && (
                        <p className="mt-1 text-xs font-medium text-amber-800">
                          Manual review required before retry.
                        </p>
                      )}
                    {notification.status === EmailNotificationStatus.ACCEPTED && (
                      <p className="mt-1 text-xs text-slate-500">{dateLabel(notification.acceptedAt)}</p>
                    )}
                  </td>
                  <td className="px-4 py-4">{notification.attemptCount}</td>
                  <td className="px-4 py-4">{dateLabel(notification.createdAt)}</td>
                  <td className="space-y-2 px-4 py-4">
                    <details>
                      <summary className="cursor-pointer font-medium text-sky-800">View details</summary>
                      <dl className="mt-2 space-y-1 text-xs text-slate-600">
                        <div><dt className="inline font-semibold">Template: </dt><dd className="inline">{notification.templateId}</dd></div>
                        {notification.details.map((detail) => (
                          <div key={detail.label}>
                            <dt className="inline font-semibold">{detail.label}: </dt>
                            <dd className="inline">{detail.value}</dd>
                          </div>
                        ))}
                        <div><dt className="inline font-semibold">Last attempt: </dt><dd className="inline">{dateLabel(notification.lastAttemptedAt)}</dd></div>
                        <div><dt className="inline font-semibold">Next retry: </dt><dd className="inline">{dateLabel(notification.nextRetryAt)}</dd></div>
                        <div><dt className="inline font-semibold">Brevo message ID: </dt><dd className="inline break-all">{notification.providerMessageId || "—"}</dd></div>
                        {notification.lastError && (
                          <div role="status" className="rounded bg-rose-50 p-2 text-rose-800">
                            <dt className="font-semibold">Last failure</dt>
                            <dd>{notification.lastError}</dd>
                          </div>
                        )}
                      </dl>
                    </details>
                    {notification.status === EmailNotificationStatus.FAILED && notification.isRetryable && (
                      <form action={retryFailedEmail.bind(null, notification.id)}>
                        <button className="rounded border border-sky-700 px-3 py-1 text-xs font-medium text-sky-800">Retry</button>
                      </form>
                    )}
                    {notification.status === EmailNotificationStatus.PENDING && (
                      <form action={cancelPendingEmail.bind(null, notification.id)}>
                        <button className="rounded border border-rose-300 px-3 py-1 text-xs font-medium text-rose-700">Cancel</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
              {data.rows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No email notifications match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <nav aria-label="Email notifications pages" className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm">
          <span className="text-slate-600">Page {data.page} of {Math.max(1, data.totalPages)} · {data.total} notifications</span>
          <div className="flex gap-2">
            {data.page > 1 && <a className="rounded border px-3 py-1" href={pageHref(data.page - 1, filters)}>Previous</a>}
            {data.page < data.totalPages && <a className="rounded border px-3 py-1" href={pageHref(data.page + 1, filters)}>Next</a>}
          </div>
        </nav>
      </section>
    </main>
  );
}
