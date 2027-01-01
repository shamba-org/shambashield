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

const SEVERITY_TONES: Record<string, string> = {
  info: "bg-blue text-paper-light",
  warning: "bg-yellow text-ink",
  critical: "bg-red text-paper-light",
};

export default async function OpsReconciliationPage() {
  const { data, forbidden, error } = await loadData();

  if (forbidden) {
    return (
      <div className="mx-auto max-w-6xl space-y-5 px-5 py-8 sm:px-6 sm:py-10">
        <h1 className="font-display text-4xl leading-none sm:text-5xl">Reconciliation</h1>
        <div className="nb-alert nb-alert-warning">
          <p className="font-bold">Operations access required.</p>
          <p className="mt-1">This area is limited to allow-listed operations admins.</p>
        </div>
        <Link href="/batches" className="nb-link text-sm">
          Back to batches
        </Link>
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="mx-auto max-w-6xl space-y-5 px-5 py-8 sm:px-6 sm:py-10">
        <h1 className="font-display text-4xl leading-none sm:text-5xl">Reconciliation</h1>
        <div className="nb-alert nb-alert-danger" role="alert">
          {error ?? "Could not load reconciliation data."}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-[3px] border-ink pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Reconciliation</h1>
          <p className="mt-3 text-sm text-muted">
            Daily chain-vs-database snapshots with the recent alert trail. A non-zero difference
            means the mirror drifted and needs an explanation.
          </p>
        </div>
        <Link href="/ops/exceptions" className="nb-button nb-button-light nb-button-sm">
          Exceptions
        </Link>
      </div>

      <section className="nb-panel overflow-hidden">
        <div className="border-b-[3px] border-ink bg-paper px-5 py-4">
          <h2 className="font-display text-2xl leading-none">Snapshots</h2>
        </div>
        {data.snapshots.length === 0 ? (
          <p className="p-5 text-sm text-muted">No snapshots yet. The worker records one row per day.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="nb-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Chain balance</th>
                  <th>Chain reserved</th>
                  <th>DB paid</th>
                  <th>DB pending</th>
                  <th>Difference</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.snapshots.map((row) => (
                  <tr key={row.date}>
                    <td className="font-mono text-xs">{row.date}</td>
                    <td>{formatUsdcAmount(BigInt(row.chainBalance))}</td>
                    <td>{formatUsdcAmount(BigInt(row.chainReserved))}</td>
                    <td>{formatUsdcAmount(BigInt(row.dbPaid))}</td>
                    <td>{formatUsdcAmount(BigInt(row.dbPending))}</td>
                    <td className="font-mono text-xs">{row.difference}</td>
                    <td>
                      <span
                        className={`nb-stamp ${
                          row.status === "matched"
                            ? "bg-green text-paper-light"
                            : "bg-red text-paper-light"
                        }`}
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

      <section className="nb-panel overflow-hidden">
        <div className="border-b-[3px] border-ink bg-paper px-5 py-4">
          <h2 className="font-display text-2xl leading-none">Recent alerts</h2>
        </div>
        {data.alerts.length === 0 ? (
          <p className="p-5 text-sm text-muted">
            No alerts sent. Stalled batches, low keeper balances, and reconcile differences alert
            here first.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="nb-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Severity</th>
                  <th>Entity</th>
                  <th>Sent at</th>
                </tr>
              </thead>
              <tbody>
                {data.alerts.map((alert, index) => (
                  <tr key={`${alert.code}-${alert.sentAt}-${index}`}>
                    <td className="font-mono text-xs">{alert.code}</td>
                    <td>
                      <span
                        className={`nb-stamp ${SEVERITY_TONES[alert.severity] ?? "bg-paper text-ink"}`}
                      >
                        {alert.severity}
                      </span>
                    </td>
                    <td className="font-mono text-xs" title={alert.entityId ?? ""}>
                      {alert.entityId === null ? "-" : shortHash(alert.entityId)}
                    </td>
                    <td className="text-xs">{formatDateTime(alert.sentAt)}</td>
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
