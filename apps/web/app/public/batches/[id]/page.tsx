import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import type { PublicBatchDetailRow } from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  batch: PublicBatchDetailRow | null;
  network: string;
  error: string | null;
}

function formatMm(valueMmX100: number): string {
  return `${(valueMmX100 / 100).toFixed(2)} mm`;
}

async function loadData(id: string): Promise<PageData> {
  try {
    const data = await apiFetch<{ batch: PublicBatchDetailRow; network: string }>(
      `/api/public/batches/${encodeURIComponent(id)}`,
      { cache: "no-store" },
    );
    return { batch: data.batch, network: data.network, error: null };
  } catch (error) {
    return {
      batch: null,
      network: "",
      error: error instanceof Error ? error.message : "Could not load the batch.",
    };
  }
}

export default async function PublicBatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { batch, network, error } = await loadData(id);

  if (batch === null) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Batch</h1>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {error ?? "Batch not found."}
        </div>
        <Link href="/public" className="text-sm text-emerald-800 underline">
          Back to transparency
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div>
        <Link href="/public" className="text-sm text-emerald-800 underline">
          ← Transparency
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{batch.seasonName}</h1>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
            {batch.status}
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Public record on {network}. Farmer identities are never published.
        </p>
      </div>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Cover terms</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Farmers enrolled</dt>
            <dd className="mt-1">{batch.enrollmentCount}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Payout per farmer</dt>
            <dd className="mt-1">{formatUsdcAmount(BigInt(batch.payoutAmountStroops))}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Total liability</dt>
            <dd className="mt-1">{formatUsdcAmount(BigInt(batch.totalLiabilityStroops))}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Evaluation date</dt>
            <dd className="mt-1">{formatDateTime(batch.evaluationAt)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">On-chain batch ID</dt>
            <dd className="mt-1">
              {batch.onchainBatchId === null ? "Not registered yet" : `#${batch.onchainBatchId}`}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Merkle root</dt>
            <dd className="mt-1 break-all font-mono text-xs">{batch.merkleRoot ?? "None"}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Trigger rule</h2>
        <p className="mt-2 text-sm text-slate-600">
          Every enrolled farmer is paid {formatUsdcAmount(BigInt(batch.payoutAmountStroops))} when
          the season rainfall for this grid cell is below {formatMm(batch.thresholdMmX100)}. Two
          independent weather sources must agree, and either may be challenged before the payout
          is final.
        </p>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Rainfall threshold</dt>
            <dd className="mt-1">{formatMm(batch.thresholdMmX100)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Observed rainfall</dt>
            <dd className="mt-1">
              {batch.proposal === null
                ? "Not observed yet"
                : formatMm(batch.proposal.rainfallMmX100)}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Evidence</h2>
        {batch.proposal === null && batch.resolution === null ? (
          <p className="mt-2 text-sm text-slate-600">
            No oracle observation has been published for this batch yet.
          </p>
        ) : (
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            {batch.proposal !== null && (
              <>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">
                    Observation status
                  </dt>
                  <dd className="mt-1">{batch.proposal.status}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Observed at</dt>
                  <dd className="mt-1">{formatDateTime(batch.proposal.observedAt)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">
                    Proposal transaction
                  </dt>
                  <dd className="mt-1 break-all font-mono text-xs">
                    {batch.proposal.txHash ?? "None"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">
                    Challenge deadline
                  </dt>
                  <dd className="mt-1">
                    {batch.proposal.challengeDeadline === null
                      ? "None"
                      : formatDateTime(batch.proposal.challengeDeadline)}
                  </dd>
                </div>
              </>
            )}
            {batch.resolution !== null && (
              <>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Outcome</dt>
                  <dd className="mt-1">{batch.resolution.outcome}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Resolved at</dt>
                  <dd className="mt-1">{formatDateTime(batch.resolution.resolvedAt)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Evidence hash</dt>
                  <dd className="mt-1 break-all font-mono text-xs">
                    {batch.resolution.evidenceHash ?? "None"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">
                    Resolution transaction
                  </dt>
                  <dd className="mt-1 break-all font-mono text-xs">
                    {batch.resolution.txHash ?? "None"}
                  </dd>
                </div>
              </>
            )}
          </dl>
        )}
      </section>
    </div>
  );
}
