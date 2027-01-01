import Link from "next/link";
import { ApiError } from "@/lib/api-client";
import { apiFetchAuthed } from "@/lib/api-server";
import type { OpsExceptionsResponse, OpsHealthResponse } from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount, shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  health: OpsHealthResponse | null;
  exceptions: OpsExceptionsResponse | null;
  forbidden: boolean;
  error: string | null;
}

async function loadData(): Promise<PageData> {
  try {
    const [health, exceptions] = await Promise.all([
      apiFetchAuthed<OpsHealthResponse>("/api/ops/health", { cache: "no-store" }),
      apiFetchAuthed<OpsExceptionsResponse>("/api/ops/exceptions", { cache: "no-store" }),
    ]);
    return { health, exceptions, forbidden: false, error: null };
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return { health: null, exceptions: null, forbidden: true, error: null };
    }
    return {
      health: null,
      exceptions: null,
      forbidden: false,
      error: error instanceof Error ? error.message : "Could not load operations data.",
    };
  }
}

function QueueCard({ label, value, alert }: { label: string; value: number; alert: boolean }) {
  return (
    <div
      className={`border-[3px] border-ink p-4 shadow-brutal-sm ${
        alert ? "bg-red text-paper-light" : "bg-paper-light text-ink"
      }`}
    >
      <p className={`font-mono text-xs ${alert ? "text-paper-light/80" : "text-muted"}`}>{label}</p>
      <p className="mt-2 font-display text-4xl leading-none">{value}</p>
    </div>
  );
}

export default async function OpsExceptionsPage() {
  const { health, exceptions, forbidden, error } = await loadData();

  if (forbidden) {
    return (
      <div className="mx-auto max-w-6xl space-y-5 px-5 py-8 sm:px-6 sm:py-10">
        <h1 className="font-display text-4xl leading-none sm:text-5xl">Operations</h1>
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

  if (health === null || exceptions === null) {
    return (
      <div className="mx-auto max-w-6xl space-y-5 px-5 py-8 sm:px-6 sm:py-10">
        <h1 className="font-display text-4xl leading-none sm:text-5xl">Operations</h1>
        <div className="nb-alert nb-alert-danger" role="alert">
          {error ?? "Could not load operations data."}
        </div>
      </div>
    );
  }

  const totalOpen =
    exceptions.enrollments.length + exceptions.claims.length + exceptions.cashouts.length;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-[3px] border-ink pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Operations</h1>
          <p className="mt-2 text-sm text-muted">
            Pool, sync, and payout queue health on {health.network}.
          </p>
        </div>
        <Link href="/ops/reconciliation" className="nb-button nb-button-light nb-button-sm">
          Reconciliation
        </Link>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <QueueCard label="Pending claims" value={health.queues.pendingClaims} alert={false} />
        <QueueCard
          label="Failed claims"
          value={health.queues.failedClaims}
          alert={health.queues.failedClaims > 0}
        />
        <QueueCard
          label="Pending cash-outs"
          value={health.queues.pendingCashouts}
          alert={false}
        />
        <QueueCard
          label="Enrollment exceptions"
          value={health.queues.openExceptions}
          alert={health.queues.openExceptions > 0}
        />
      </section>

      <section className="nb-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl leading-none">Pool health</h2>
          {health.chain.configured ? (
            <div className="flex flex-wrap gap-2">
              <span
                className={`nb-stamp ${
                  health.chain.usdcFrozen
                    ? "bg-red text-paper-light"
                    : "bg-green text-paper-light"
                }`}
              >
                USDC {health.chain.usdcFrozen ? "frozen" : "live"}
              </span>
              {health.chain.enrollmentPaused ? (
                <span className="nb-stamp bg-yellow text-ink">enrollment paused</span>
              ) : null}
            </div>
          ) : null}
        </div>
        {health.chain.configured ? (
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div className="nb-kv">
              <dt>Pool balance</dt>
              <dd>{formatUsdcAmount(BigInt(health.chain.poolBalance ?? "0"))}</dd>
            </div>
            <div className="nb-kv">
              <dt>Reserved liability</dt>
              <dd>{formatUsdcAmount(BigInt(health.chain.reservedLiability ?? "0"))}</dd>
            </div>
            <div className="nb-kv">
              <dt>Free capital</dt>
              <dd>{formatUsdcAmount(BigInt(health.chain.freeCapital ?? "0"))}</dd>
            </div>
            <div className="nb-kv">
              <dt>Next batch ID</dt>
              <dd>{health.chain.nextBatchId ?? "-"}</dd>
            </div>
            <div className="nb-kv">
              <dt>Open proposals</dt>
              <dd>{health.chain.openProposals ?? "-"}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-muted">
            The pool contract is not deployed on this network yet, so chain figures are
            unavailable.
          </p>
        )}
        <p className="mt-5 border-t-2 border-ink pt-4 text-sm">
          <span className="font-mono text-xs text-muted">Chain sync: </span>
          <span className="font-semibold">
            {health.sync === null
              ? "no sync yet."
              : `ledger ${health.sync.lastLedger}, updated ${health.sync.updatedAt === null ? "never" : formatDateTime(health.sync.updatedAt)}.`}
          </span>
        </p>
      </section>

      <section className="nb-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-ink bg-paper px-5 py-4">
          <h2 className="font-display text-2xl leading-none">Open exceptions ({totalOpen})</h2>
          <span className={`nb-stamp ${totalOpen > 0 ? "bg-red text-paper-light" : "bg-green text-paper-light"}`}>
            {totalOpen === 0 ? "Clear" : "Needs review"}
          </span>
        </div>
        {totalOpen === 0 ? (
          <p className="p-5 text-sm text-muted">Nothing needs manual review.</p>
        ) : (
          <div className="space-y-8 p-5">
            {exceptions.enrollments.length > 0 ? (
              <div>
                <h3 className="font-bold">Enrollments needing review</h3>
                <div className="mt-3 overflow-x-auto border-2 border-ink">
                  <table className="nb-table">
                    <thead>
                      <tr>
                        <th>Enrollment</th>
                        <th>Batch</th>
                        <th>Wallet</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exceptions.enrollments.map((row) => (
                        <tr key={row.enrollmentId}>
                          <td
                            data-label="Enrollment"
                            className="font-mono text-xs"
                            title={row.enrollmentId}
                          >
                            {shortHash(row.enrollmentId)}
                          </td>
                          <td data-label="Batch">
                            <Link href={`/batches/${row.batchId}`} className="nb-link font-mono text-xs">
                              {shortHash(row.batchId)}
                            </Link>
                          </td>
                          <td data-label="Wallet" className="font-mono text-xs" title={row.wallet}>
                            {shortHash(row.wallet)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {exceptions.claims.length > 0 ? (
              <div>
                <h3 className="font-bold">Failed claims</h3>
                <div className="mt-3 overflow-x-auto border-2 border-ink">
                  <table className="nb-table">
                    <thead>
                      <tr>
                        <th>Claim</th>
                        <th>Batch</th>
                        <th>Failure</th>
                        <th>Attempts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exceptions.claims.map((row) => (
                        <tr key={row.claimId}>
                          <td
                            data-label="Claim"
                            className="font-mono text-xs"
                            title={row.claimId}
                          >
                            {shortHash(row.claimId)}
                          </td>
                          <td data-label="Batch">
                            <Link href={`/batches/${row.batchId}`} className="nb-link font-mono text-xs">
                              {shortHash(row.batchId)}
                            </Link>
                          </td>
                          <td data-label="Failure" className="font-mono text-xs">
                            {row.failureCode ?? "-"}
                          </td>
                          <td data-label="Attempts">{row.attempts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {exceptions.cashouts.length > 0 ? (
              <div>
                <h3 className="font-bold">Failed cash-outs</h3>
                <div className="mt-3 overflow-x-auto border-2 border-ink">
                  <table className="nb-table">
                    <thead>
                      <tr>
                        <th>Claim</th>
                        <th>Provider</th>
                        <th>Failure</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exceptions.cashouts.map((row, index) => (
                        <tr key={`${row.claimId}-${row.provider}-${index}`}>
                          <td
                            data-label="Claim"
                            className="font-mono text-xs"
                            title={row.claimId}
                          >
                            {shortHash(row.claimId)}
                          </td>
                          <td data-label="Provider">{row.provider}</td>
                          <td data-label="Failure" className="font-mono text-xs">
                            {row.failureCode ?? "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
