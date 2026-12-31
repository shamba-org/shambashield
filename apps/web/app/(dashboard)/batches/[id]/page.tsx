import Link from "next/link";
import { formatMmX100 } from "@shambashield/shared";
import { apiFetchAuthed } from "@/lib/api-server";
import type {
  BatchDetailResponse,
  BatchPayoutsResponse,
  PayoutRow,
} from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount, shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  detail: BatchDetailResponse | null;
  payouts: BatchPayoutsResponse | null;
  error: string | null;
}

async function loadData(id: string): Promise<PageData> {
  try {
    const [detail, payouts] = await Promise.all([
      apiFetchAuthed<BatchDetailResponse>(`/api/batches/${encodeURIComponent(id)}`, {
        cache: "no-store",
      }),
      apiFetchAuthed<BatchPayoutsResponse>(`/api/batches/${encodeURIComponent(id)}/payouts`, {
        cache: "no-store",
      }),
    ]);
    return { detail, payouts, error: null };
  } catch (error) {
    return {
      detail: null,
      payouts: null,
      error: error instanceof Error ? error.message : "Could not load the batch.",
    };
  }
}

function PayoutProof({ row }: { row: PayoutRow }) {
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-emerald-800">
        {row.proof.length} {row.proof.length === 1 ? "hash" : "hashes"}
      </summary>
      {row.proof.length === 0 ? (
        <p className="mt-1 text-slate-500">Empty proof (single-leaf tree).</p>
      ) : (
        <ol className="mt-1 space-y-1 break-all font-mono text-[11px] text-slate-600">
          {row.proof.map((hash) => (
            <li key={hash}>{hash}</li>
          ))}
        </ol>
      )}
    </details>
  );
}

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { detail, payouts, error } = await loadData(id);

  if (detail === null || payouts === null) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Batch</h1>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-medium">Could not load this batch.</p>
          <p className="mt-1">{error ?? "Batch not found."}</p>
        </div>
        <Link href="/batches" className="text-sm text-emerald-800 underline">
          Back to batches
        </Link>
      </div>
    );
  }

  const { batch } = detail;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/batches" className="text-sm text-emerald-800 underline">
            ← Batches
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">{batch.seasonName}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {batch.gridCellId} · {batch.timezone} · created {formatDateTime(batch.createdAt)}
          </p>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
          {batch.status} · local draft
        </span>
      </div>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-medium">
          Not confirmed: this batch is not registered on Testnet. No payout is claimable.
        </p>
        <p className="mt-1">
          Network configured: <strong>{detail.network}</strong>. The Merkle root below is a local
          preview. Final payout leaves must use the confirmed on-chain batch ID.
        </p>
      </div>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Batch rules</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Trigger rule</dt>
            <dd className="mt-1">
              Rainfall is strictly below {formatMmX100(batch.thresholdMmX100)} mm at evaluation.
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Enrolled farmers</dt>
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
            <dt className="text-xs uppercase tracking-wide text-slate-500">Premium</dt>
            <dd className="mt-1">{formatUsdcAmount(BigInt(batch.premiumStroops))}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">On-chain batch ID</dt>
            <dd className="mt-1">
              {batch.onchainBatchId === null ? "Not assigned (local draft)" : batch.onchainBatchId}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Season start</dt>
            <dd className="mt-1">{formatDateTime(batch.seasonStart)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Season end</dt>
            <dd className="mt-1">{formatDateTime(batch.seasonEnd)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Evaluation date</dt>
            <dd className="mt-1">{formatDateTime(batch.evaluationAt)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Transaction hash</dt>
            <dd className="mt-1">{batch.txHash === null ? "None (not submitted)" : batch.txHash}</dd>
          </div>
        </dl>
        <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">Preview Merkle root</p>
            <p className="mt-1 break-all font-mono text-xs">{batch.merkleRoot ?? "None"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">
              Preview leaf batch ID
            </p>
            <p className="mt-1 font-mono text-xs">{detail.previewLeafBatchId}</p>
            <p className="mt-1 text-xs text-slate-500">
              Temporary local value derived from the off-chain batch ID. Rebuild proofs after
              Testnet registration assigns the real on-chain batch ID.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Merkle payouts</h2>
            <p className="mt-1 text-sm text-slate-600">{payouts.note}</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            Payout status: {payouts.payoutStatus}
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2 pr-4">Farmer</th>
                <th className="py-2 pr-4">Wallet</th>
                <th className="py-2 pr-4">Payout</th>
                <th className="py-2 pr-4">Leaf hash</th>
                <th className="py-2 pr-4">Proof</th>
                <th className="py-2 pr-4">Proof check</th>
                <th className="py-2">Payout status</th>
              </tr>
            </thead>
            <tbody>
              {payouts.payouts.map((row) => (
                <tr key={row.enrollmentId} className="border-b border-slate-100 last:border-0">
                  <td className="py-3 pr-4">
                    <span className="font-mono text-xs">{row.externalRef}</span>
                    <p className="text-xs text-slate-600">{row.displayName}</p>
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs" title={row.wallet}>
                    {shortHash(row.wallet)}
                  </td>
                  <td className="py-3 pr-4">{formatUsdcAmount(BigInt(row.amountStroops))}</td>
                  <td className="py-3 pr-4 font-mono text-xs" title={row.leafHash}>
                    {shortHash(row.leafHash)}
                  </td>
                  <td className="py-3 pr-4">
                    <PayoutProof row={row} />
                  </td>
                  <td className="py-3 pr-4">
                    <span
                      className={
                        row.proofValid
                          ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900"
                          : "rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-900"
                      }
                    >
                      {row.proofValid ? "Matches local root" : "Mismatch"}
                    </span>
                  </td>
                  <td className="py-3">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                      Not confirmed
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          Testnet batch submission, weather proposals, and claims are not implemented in this
          local slice. No claim record is created and no payout has been submitted or paid.
        </div>
      </section>
    </div>
  );
}
