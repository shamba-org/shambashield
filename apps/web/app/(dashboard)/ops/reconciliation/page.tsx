import Link from "next/link";
import { ApiError } from "@/lib/api-client";
import { apiFetchAuthed } from "@/lib/api-server";
import type { OpsReconciliationResponse } from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount, shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  data: OpsReconciliationResponse | null;
  forbidden: boolean;
  error: string | null;
}

async function loadData(): Promise<PageData> {
  try {
    const data = await apiFetchAuthed<OpsReconciliationResponse>("/api/ops/reconciliation", {
      cache: "no-store",
    });
    return { data, forbidden: false, error: null };
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return { data: null, forbidden: true, error: null };
    }
    return {
      data: null,
      forbidden: false,
      error: error instanceof Error ? error.message : "Could not load reconciliation data.",
    };
  }
}

const SEVERITY_STYLES: Record<string, string> = {
  info: "bg-sky-100 text-sky-900",
  warning: "bg-amber-100 text-amber-900",
  critical: "bg-red-100 text-red-900",
};

export default async function OpsReconciliationPage() {
  const { data, forbidden, error } = await loadData();

  if (forbidden) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Reconciliation</h1>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-medium">Operations access required.</p>
          <p className="mt-1">This area is limited to allow-listed operations admins.</p>
        </div>
        <Link href="/batches" className="text-sm text-emerald-800 underline">
          Back to batches
        </Link>
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Reconciliation</h1>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {error ?? "Could not load reconciliation data."}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reconciliation</h1>
          <p className="mt-1 text-sm text-slate-600">
            Daily chain-vs-database snapshots with the recent alert trail. A non-zero
            difference means the mirror drifted and needs an explanation.
          </p>
        </div>
        <Link
          href="/ops/exceptions"
          className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50"
        >
          ← Exceptions
        </Link>
      </div>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Snapshots</h2>
        {data.snapshots.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            No snapshots yet. The worker records one row per day.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Chain balance</th>
                  <th className="py-2 pr-4">Chain reserved</th>
                  <th className="py-2 pr-4">DB paid</th>
                  <th className="py-2 pr-4">DB pending</th>
                  <th className="py-2 pr-4">Difference</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.snapshots.map((row) => (
                  <tr key={row.date} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-4 font-mono text-xs">{row.date}</td>
                    <td className="py-2 pr-4">{formatUsdcAmount(BigInt(row.chainBalance))}</td>
                    <td className="py-2 pr-4">{formatUsdcAmount(BigInt(row.chainReserved))}</td>
                    <td className="py-2 pr-4">{formatUsdcAmount(BigInt(row.dbPaid))}</td>
                    <td className="py-2 pr-4">{formatUsdcAmount(BigInt(row.dbPending))}</td>
                    <td className="py-2 pr-4 font-mono text-xs">{row.difference}</td>
                    <td className="py-2">
                      <span
                        className={
                          row.status === "matched"
                            ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900"
                            : "rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-900"
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Recent alerts</h2>
        {data.alerts.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            No alerts sent. Stalled batches, low keeper balances, and reconcile differences
            alert here first.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Code</th>
                  <th className="py-2 pr-4">Severity</th>
                  <th className="py-2 pr-4">Entity</th>
                  <th className="py-2">Sent at</th>
                </tr>
              </thead>
              <tbody>
                {data.alerts.map((alert, index) => (
                  <tr
                    key={`${alert.code}-${alert.sentAt}-${index}`}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-2 pr-4 font-mono text-xs">{alert.code}</td>
                    <td className="py-2 pr-4">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${SEVERITY_STYLES[alert.severity] ?? "bg-slate-100 text-slate-700"}`}
                      >
                        {alert.severity}
                      </span>
                    </td>
                    <td className="py-2 pr-4 font-mono text-xs" title={alert.entityId ?? ""}>
                      {alert.entityId === null ? "—" : shortHash(alert.entityId)}
                    </td>
                    <td className="py-2 text-xs">{formatDateTime(alert.sentAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
