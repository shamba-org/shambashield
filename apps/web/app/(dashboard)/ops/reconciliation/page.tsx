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
          <p className="mt-1">This page is for operations admins only.</p>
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
          <p className="mt-2 text-sm text-muted">
            Daily chain-vs-database checks and recent alerts.
          </p>
        </div>
        <Link href="/ops/exceptions" className="nb-button nb-button-light nb-button-sm">
          Exceptions
        </Link>
      </div>

      {data.snapshots.length === 0 && data.alerts.length === 0 ? (
        <section className="nb-panel p-5">
          <p className="text-sm text-muted">No snapshots or alerts yet.</p>
        </section>
      ) : (
        <>
          <section className="nb-panel overflow-hidden">
            <div className="border-b-[3px] border-ink bg-paper px-5 py-3">
              <h2 className="font-display text-2xl leading-none">Snapshots</h2>
            </div>
            {data.snapshots.length === 0 ? (
              <p className="p-5 text-sm text-muted">No snapshots yet.</p>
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
                        <td data-label="Date" className="font-mono text-xs">
                          {row.date}
                        </td>
                        <td data-label="Chain balance">
                          {formatUsdcAmount(BigInt(row.chainBalance))}
                        </td>
                        <td data-label="Chain reserved">
                          {formatUsdcAmount(BigInt(row.chainReserved))}
                        </td>
                        <td data-label="DB paid">{formatUsdcAmount(BigInt(row.dbPaid))}</td>
                        <td data-label="DB pending">
                          {formatUsdcAmount(BigInt(row.dbPending))}
                        </td>
                        <td data-label="Difference" className="font-mono text-xs">
                          {row.difference}
                        </td>
                        <td data-label="Status">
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
            <div className="border-b-[3px] border-ink bg-paper px-5 py-3">
              <h2 className="font-display text-2xl leading-none">Recent alerts</h2>
            </div>
            {data.alerts.length === 0 ? (
              <p className="p-5 text-sm text-muted">No alerts sent.</p>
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
                        <td data-label="Code" className="font-mono text-xs">
                          {alert.code}
                        </td>
                        <td data-label="Severity">
                          <span
                            className={`nb-stamp ${SEVERITY_TONES[alert.severity] ?? "bg-paper text-ink"}`}
                          >
                            {alert.severity}
                          </span>
                        </td>
                        <td
                          data-label="Entity"
                          className="font-mono text-xs"
                          title={alert.entityId ?? ""}
                        >
                          {alert.entityId === null ? "-" : shortHash(alert.entityId)}
                        </td>
                        <td data-label="Sent at" className="text-xs">
                          {formatDateTime(alert.sentAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
