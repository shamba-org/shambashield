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
      className={`rounded-xl border p-4 ${
        alert ? "border-red-200 bg-red-50" : "border-emerald-900/10 bg-white"
      }`}
    >
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

export default async function OpsExceptionsPage() {
  const { health, exceptions, forbidden, error } = await loadData();

  if (forbidden) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Operations</h1>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-medium">Operations access required.</p>
          <p className="mt-1">
            This area is limited to allow-listed operations admins. Cooperative members use the
            batches and farmers workspaces instead.
          </p>
        </div>
        <Link href="/batches" className="text-sm text-emerald-800 underline">
          Back to batches
        </Link>
      </div>
    );
  }

  if (health === null || exceptions === null) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Operations</h1>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {error ?? "Could not load operations data."}
        </div>
      </div>
    );
  }

  const totalOpen =
    exceptions.enrollments.length + exceptions.claims.length + exceptions.cashouts.length;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Operations</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pool, sync, and payout queue health on {health.network}. IDs and codes only; no
            farmer PII on this page.
          </p>
        </div>
        <Link
          href="/ops/reconciliation"
          className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50"
        >
          Reconciliation →
        </Link>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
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
          label="Open exceptions"
          value={health.queues.openExceptions}
          alert={health.queues.openExceptions > 0}
        />
        <QueueCard label="Active batches" value={health.queues.openBatches} alert={false} />
      </section>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Pool and sync</h2>
        {health.chain.configured ? (
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Pool balance</dt>
              <dd className="mt-1">{formatUsdcAmount(BigInt(health.chain.poolBalance ?? "0"))}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">
                Reserved liability
              </dt>
              <dd className="mt-1">
                {formatUsdcAmount(BigInt(health.chain.reservedLiability ?? "0"))}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Free capital</dt>
              <dd className="mt-1">{formatUsdcAmount(BigInt(health.chain.freeCapital ?? "0"))}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Next batch ID</dt>
              <dd className="mt-1">{health.chain.nextBatchId ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Open proposals</dt>
              <dd className="mt-1">{health.chain.openProposals ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Flags</dt>
              <dd className="mt-1 flex flex-wrap gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    health.chain.usdcFrozen
                      ? "bg-red-100 text-red-900"
                      : "bg-emerald-100 text-emerald-900"
                  }`}
                >
                  USDC {health.chain.usdcFrozen ? "frozen" : "live"}
                </span>
                {health.chain.enrollmentPaused ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                    enrollment paused
                  </span>
                ) : null}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-slate-600">
            The pool contract is not deployed on this network yet, so chain figures are
            unavailable.
          </p>
        )}
        <div className="mt-4 border-t border-slate-100 pt-4 text-sm">
          <p className="text-xs uppercase tracking-wide text-slate-500">Chain sync cursor</p>
          <p className="mt-1">
            {health.sync === null
              ? "No sync has run yet."
              : `Ledger ${health.sync.lastLedger} · updated ${health.sync.updatedAt === null ? "never" : formatDateTime(health.sync.updatedAt)}`}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Open exceptions ({totalOpen})</h2>
        {totalOpen === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            Nothing needs manual review. Failed claims, declined cash-outs, and exhausted
            enrollments land here.
          </p>
        ) : (
          <div className="mt-4 space-y-6">
            {exceptions.enrollments.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium">Enrollments needing review</h3>
                <div className="mt-2 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">Enrollment</th>
                        <th className="py-2 pr-4">Batch</th>
                        <th className="py-2">Wallet</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exceptions.enrollments.map((row) => (
                        <tr key={row.enrollmentId} className="border-b border-slate-100 last:border-0">
                          <td className="py-2 pr-4 font-mono text-xs" title={row.enrollmentId}>
                            {shortHash(row.enrollmentId)}
                          </td>
                          <td className="py-2 pr-4">
                            <Link
                              href={`/batches/${row.batchId}`}
                              className="font-mono text-xs text-emerald-800 underline"
                            >
                              {shortHash(row.batchId)}
                            </Link>
                          </td>
                          <td className="py-2 font-mono text-xs" title={row.wallet}>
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
                <h3 className="text-sm font-medium">Failed claims</h3>
                <div className="mt-2 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">Claim</th>
                        <th className="py-2 pr-4">Batch</th>
                        <th className="py-2 pr-4">Failure</th>
                        <th className="py-2">Attempts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exceptions.claims.map((row) => (
                        <tr key={row.claimId} className="border-b border-slate-100 last:border-0">
                          <td className="py-2 pr-4 font-mono text-xs" title={row.claimId}>
                            {shortHash(row.claimId)}
                          </td>
                          <td className="py-2 pr-4">
                            <Link
                              href={`/batches/${row.batchId}`}
                              className="font-mono text-xs text-emerald-800 underline"
                            >
                              {shortHash(row.batchId)}
                            </Link>
                          </td>
                          <td className="py-2 font-mono text-xs">{row.failureCode ?? "—"}</td>
                          <td className="py-2">{row.attempts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {exceptions.cashouts.length > 0 ? (
              <div>
                <h3 className="text-sm font-medium">Failed cash-outs</h3>
                <div className="mt-2 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">Claim</th>
                        <th className="py-2 pr-4">Provider</th>
                        <th className="py-2">Failure</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exceptions.cashouts.map((row, index) => (
                        <tr
                          key={`${row.claimId}-${row.provider}-${index}`}
                          className="border-b border-slate-100 last:border-0"
                        >
                          <td className="py-2 pr-4 font-mono text-xs" title={row.claimId}>
                            {shortHash(row.claimId)}
                          </td>
                          <td className="py-2">{row.provider}</td>
                          <td className="py-2 font-mono text-xs">{row.failureCode ?? "—"}</td>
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
