import Link from "next/link";
import { formatMmX100 } from "@shambashield/shared";
import { apiFetchAuthed } from "@/lib/api-server";
import type {
  BatchDetailResponse,
  BatchPayoutsResponse,
  OrganizationSummary,
  PayoutRow,
  PayoutStatus,
} from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount, shortHash } from "@/lib/format";
import { ChallengePanel } from "@/components/batches/ChallengePanel";
import { RegisterBatchPanel } from "@/components/batches/RegisterBatchPanel";
import { ResolvePanel } from "@/components/batches/ResolvePanel";

export const dynamic = "force-dynamic";

interface PageData {
  detail: BatchDetailResponse | null;
  payouts: BatchPayoutsResponse | null;
  settlementAddress: string;
  error: string | null;
}

async function loadData(id: string): Promise<PageData> {
  try {
    const detail = await apiFetchAuthed<BatchDetailResponse>(
      `/api/batches/${encodeURIComponent(id)}`,
      { cache: "no-store" },
    );
    const [payouts, org] = await Promise.all([
      apiFetchAuthed<BatchPayoutsResponse>(`/api/batches/${encodeURIComponent(id)}/payouts`, {
        cache: "no-store",
      }),
      apiFetchAuthed<{ organization: OrganizationSummary }>(
        `/api/orgs/${encodeURIComponent(detail.batch.orgId)}`,
        { cache: "no-store" },
      ),
    ]);
    return { detail, payouts, settlementAddress: org.organization.settlementAddress, error: null };
  } catch (error) {
    return {
      detail: null,
      payouts: null,
      settlementAddress: "",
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

const PAYOUT_STATUS_STYLES: Record<PayoutStatus, string> = {
  unconfirmed: "bg-slate-100 text-slate-700",
  submitted: "bg-sky-100 text-sky-900",
  confirmed: "bg-emerald-100 text-emerald-900",
  failed: "bg-red-100 text-red-900",
};

function statusBanner(status: string, onchainBatchId: string | null, network: string) {
  if (status === "draft" && onchainBatchId === null) {
    return {
      style: "border-amber-300 bg-amber-50 text-amber-950",
      title: "Local draft: this batch is not registered on Testnet. No payout is claimable.",
      body: `Network configured: ${network}. Register below with the cooperative wallet, then proofs rebuild against the confirmed on-chain batch ID.`,
    };
  }
  if (status === "pending_chain") {
    return {
      style: "border-sky-300 bg-sky-50 text-sky-950",
      title: "Registration submitted. Chain sync is picking up the on-chain batch ID.",
      body: `Network: ${network}. Reload in a minute; the status flips to active once the registration event lands.`,
    };
  }
  if (status === "triggered") {
    return {
      style: "border-emerald-300 bg-emerald-50 text-emerald-950",
      title: "Triggered: payouts are due. The keeper submits claims per enrolled farmer.",
      body: `Network: ${network}. Claim states below update as transactions confirm on chain.`,
    };
  }
  if (status === "expired") {
    return {
      style: "border-slate-300 bg-slate-50 text-slate-800",
      title: "Expired: the season ended without triggering. No payouts are due.",
      body: `Network: ${network}.`,
    };
  }
  if (status === "disputed") {
    return {
      style: "border-red-300 bg-red-50 text-red-900",
      title: "Disputed: the cooperative challenged the oracle proposal.",
      body: `Network: ${network}. An admin resolution settles the batch.`,
    };
  }
  return {
    style: "border-emerald-300 bg-emerald-50 text-emerald-950",
    title: `Registered on ${network} as on-chain batch ${onchainBatchId ?? "…"}.`,
    body: "Weather evaluation, proposals, and claims run through the worker from here.",
  };
}

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { detail, payouts, settlementAddress, error } = await loadData(id);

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
  const banner = statusBanner(batch.status, batch.onchainBatchId, detail.network);
  const challengeOpen =
    detail.proposal !== null &&
    detail.proposal.status === "proposed" &&
    detail.proposal.challengeDeadline !== null &&
    new Date(detail.proposal.challengeDeadline).getTime() > Date.now();
  const showResolve = batch.onchainBatchId !== null && detail.resolution === null;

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
          {batch.status}
          {batch.onchainBatchId === null ? " · local draft" : ` · on-chain #${batch.onchainBatchId}`}
        </span>
      </div>

      <div className={`rounded-xl border p-4 text-sm ${banner.style}`}>
        <p className="font-medium">{banner.title}</p>
        <p className="mt-1">{banner.body}</p>
      </div>

      {batch.status === "draft" && batch.onchainBatchId === null ? (
        <RegisterBatchPanel
          batchId={batch.id}
          network={detail.network}
          defaultSource={settlementAddress}
        />
      ) : null}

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
            <dd className="mt-1 break-all font-mono text-xs">
              {batch.txHash === null ? "None (not submitted)" : batch.txHash}
            </dd>
          </div>
        </dl>
        <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">Merkle root</p>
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

      {detail.proposal !== null ? (
        <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-lg font-semibold">Oracle proposal</h2>
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-medium text-sky-900">
              {detail.proposal.status}
            </span>
          </div>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Observed rainfall</dt>
              <dd className="mt-1">{formatMmX100(detail.proposal.rainfallMmX100)} mm</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Observed at</dt>
              <dd className="mt-1">{formatDateTime(detail.proposal.observedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Challenge deadline</dt>
              <dd className="mt-1">
                {detail.proposal.challengeDeadline === null
                  ? "Not set yet"
                  : formatDateTime(detail.proposal.challengeDeadline)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Proposal tx</dt>
              <dd className="mt-1 break-all font-mono text-xs">
                {detail.proposal.txHash ?? "Not submitted yet"}
              </dd>
            </div>
          </dl>
          <p className="mt-3 break-all font-mono text-xs text-slate-500">
            data hash {detail.proposal.dataHash}
          </p>
        </section>
      ) : null}

      {challengeOpen ? (
        <ChallengePanel
          batchId={batch.id}
          network={detail.network}
          defaultSource={settlementAddress}
        />
      ) : null}

      {detail.resolution !== null ? (
        <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="text-lg font-semibold">Resolution</h2>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-900">
              {detail.resolution.outcome}
            </span>
          </div>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Method</dt>
              <dd className="mt-1">{detail.resolution.method}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Resolved at</dt>
              <dd className="mt-1">{formatDateTime(detail.resolution.resolvedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Evidence hash</dt>
              <dd className="mt-1 break-all font-mono text-xs">{detail.resolution.evidenceHash}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Resolution tx</dt>
              <dd className="mt-1 break-all font-mono text-xs">
                {detail.resolution.txHash ?? "Unknown"}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      {showResolve ? (
        <details className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">
            Admin fallback resolution (ops only)
          </summary>
          <div className="mt-4">
            <ResolvePanel
              batchId={batch.id}
              network={detail.network}
              defaultSource=""
            />
          </div>
        </details>
      ) : null}

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Merkle payouts</h2>
            <p className="mt-1 text-sm text-slate-600">{payouts.note}</p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${PAYOUT_STATUS_STYLES[payouts.payoutStatus]}`}
          >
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
                      {row.proofValid ? "Matches root" : "Mismatch"}
                    </span>
                  </td>
                  <td className="py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${PAYOUT_STATUS_STYLES[row.payoutStatus]}`}
                    >
                      {row.payoutStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          Claims are submitted by the keeper once the batch triggers, and chain events confirm
          each payout. Cash-out to mobile money follows confirmed claims.
        </div>
      </section>
    </div>
  );
}
