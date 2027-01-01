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
import { RainGauge } from "@/components/ui/RainGauge";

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
      <summary className="cursor-pointer font-mono font-semibold text-blue underline decoration-2 underline-offset-2">
        {row.proof.length} {row.proof.length === 1 ? "hash" : "hashes"}
      </summary>
      {row.proof.length === 0 ? (
        <p className="mt-1 text-muted">Empty proof (single-leaf tree).</p>
      ) : (
        <ol className="mt-2 space-y-1 break-all border-l-4 border-ink pl-3 font-mono text-[11px] text-muted">
          {row.proof.map((hash) => (
            <li key={hash}>{hash}</li>
          ))}
        </ol>
      )}
    </details>
  );
}

const PAYOUT_STATUS_TONES: Record<PayoutStatus, string> = {
  unconfirmed: "bg-paper text-ink",
  submitted: "bg-blue text-paper-light",
  confirmed: "bg-green text-paper-light",
  failed: "bg-red text-paper-light",
};

const BATCH_STATUS_TONES: Record<string, string> = {
  draft: "bg-yellow text-ink",
  pending_chain: "bg-blue text-paper-light",
  active: "bg-blue text-paper-light",
  trigger_proposed: "bg-yellow text-ink",
  triggered: "bg-green text-paper-light",
  expired: "bg-paper text-ink",
  disputed: "bg-red text-paper-light",
  chain_failed: "bg-red text-paper-light",
};

function statusBanner(status: string, onchainBatchId: string | null, network: string) {
  if (status === "draft" && onchainBatchId === null) {
    return {
      tone: "nb-alert-warning",
      title: "Local draft: this batch is not registered on Testnet. No payout is claimable.",
      body: `Network configured: ${network}. Register below with the cooperative wallet, then proofs rebuild against the confirmed on-chain batch ID.`,
    };
  }
  if (status === "pending_chain") {
    return {
      tone: "nb-alert-info",
      title: "Registration submitted. Chain sync is picking up the on-chain batch ID.",
      body: `Network: ${network}. Reload in a minute; the status flips to active once the registration event lands.`,
    };
  }
  if (status === "triggered") {
    return {
      tone: "nb-alert-success",
      title: "Triggered: payouts are due. The keeper submits claims per enrolled farmer.",
      body: `Network: ${network}. Claim states below update as transactions confirm on chain.`,
    };
  }
  if (status === "expired") {
    return {
      tone: "nb-alert",
      title: "Expired: the season ended without triggering. No payouts are due.",
      body: `Network: ${network}.`,
    };
  }
  if (status === "disputed") {
    return {
      tone: "nb-alert-danger",
      title: "Disputed: the cooperative challenged the oracle proposal.",
      body: `Network: ${network}. An admin resolution settles the batch.`,
    };
  }
  return {
    tone: "nb-alert-info",
    title: `Registered on ${network} as on-chain batch ${onchainBatchId ?? "..."}.`,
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
      <div className="mx-auto max-w-6xl space-y-5 px-5 py-8 sm:px-6 sm:py-10">
        <Link href="/batches" className="nb-link text-sm">
          Back to batches
        </Link>
        <h1 className="font-display text-4xl leading-none sm:text-5xl">Batch</h1>
        <div className="nb-alert nb-alert-danger" role="alert">
          <p className="font-bold">Could not load this batch.</p>
          <p className="mt-1">{error ?? "Batch not found."}</p>
        </div>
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
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b-[3px] border-ink pb-5">
        <div>
          <Link href="/batches" className="nb-link text-sm">
            Back to batches
          </Link>
          <h1 className="mt-2 font-display text-4xl leading-none sm:text-5xl">
            {batch.seasonName}
          </h1>
          <p className="mt-2 font-mono text-xs text-muted">
            Grid cell {batch.gridCellId}. {batch.timezone}. Created {formatDateTime(batch.createdAt)}.
          </p>
        </div>
        <span className={`nb-stamp ${BATCH_STATUS_TONES[batch.status] ?? "bg-paper text-ink"}`}>
          {batch.status}
          {batch.onchainBatchId === null ? " / local draft" : ` / on-chain #${batch.onchainBatchId}`}
        </span>
      </div>

      <div className={`${banner.tone} text-sm`}>
        <p className="font-bold">{banner.title}</p>
        <p className="mt-1">{banner.body}</p>
      </div>

      {batch.status === "draft" && batch.onchainBatchId === null ? (
        <RegisterBatchPanel
          batchId={batch.id}
          network={detail.network}
          defaultSource={settlementAddress}
        />
      ) : null}

      <section className="nb-panel p-5 sm:p-6">
        <h2 className="font-display text-2xl leading-none">Batch rules</h2>
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div className="nb-kv">
            <dt>Trigger rule</dt>
            <dd>Rainfall is strictly below {formatMmX100(batch.thresholdMmX100)} mm at evaluation.</dd>
          </div>
          <div className="nb-kv">
            <dt>Enrolled farmers</dt>
            <dd>{batch.enrollmentCount}</dd>
          </div>
          <div className="nb-kv">
            <dt>Payout per farmer</dt>
            <dd>{formatUsdcAmount(BigInt(batch.payoutAmountStroops))}</dd>
          </div>
          <div className="nb-kv">
            <dt>Total liability</dt>
            <dd>{formatUsdcAmount(BigInt(batch.totalLiabilityStroops))}</dd>
          </div>
          <div className="nb-kv">
            <dt>Premium</dt>
            <dd>{formatUsdcAmount(BigInt(batch.premiumStroops))}</dd>
          </div>
          <div className="nb-kv">
            <dt>On-chain batch ID</dt>
            <dd>{batch.onchainBatchId === null ? "Not assigned (local draft)" : batch.onchainBatchId}</dd>
          </div>
          <div className="nb-kv">
            <dt>Season start</dt>
            <dd>{formatDateTime(batch.seasonStart)}</dd>
          </div>
          <div className="nb-kv">
            <dt>Season end</dt>
            <dd>{formatDateTime(batch.seasonEnd)}</dd>
          </div>
          <div className="nb-kv">
            <dt>Evaluation date</dt>
            <dd>{formatDateTime(batch.evaluationAt)}</dd>
          </div>
          <div className="nb-kv">
            <dt>Transaction hash</dt>
            <dd className="break-all font-mono text-xs font-normal">
              {batch.txHash === null ? "None (not submitted)" : batch.txHash}
            </dd>
          </div>
        </dl>
        <div className="mt-5 border-t-2 border-ink pt-4">
          <p className="font-mono text-xs text-muted">Merkle root</p>
          <p className="mt-1 break-all font-mono text-xs">{batch.merkleRoot ?? "None"}</p>
        </div>
      </section>

      {detail.proposal !== null ? (
        <section className="nb-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-display text-2xl leading-none">Oracle proposal</h2>
            <span className="nb-stamp bg-blue text-paper-light">{detail.proposal.status}</span>
          </div>
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div className="nb-kv">
              <dt>Observed rainfall</dt>
              <dd>{formatMmX100(detail.proposal.rainfallMmX100)} mm</dd>
            </div>
            <div className="nb-kv">
              <dt>Observed at</dt>
              <dd>{formatDateTime(detail.proposal.observedAt)}</dd>
            </div>
            <div className="nb-kv">
              <dt>Challenge deadline</dt>
              <dd>
                {detail.proposal.challengeDeadline === null
                  ? "Not set yet"
                  : formatDateTime(detail.proposal.challengeDeadline)}
              </dd>
            </div>
            <div className="nb-kv">
              <dt>Proposal tx</dt>
              <dd className="break-all font-mono text-xs font-normal">
                {detail.proposal.txHash ?? "Not submitted yet"}
              </dd>
            </div>
          </dl>
          <div className="mt-5">
            <RainGauge
              thresholdMmX100={batch.thresholdMmX100}
              observedMmX100={detail.proposal.rainfallMmX100}
            />
          </div>
          <p className="mt-4 break-all font-mono text-xs text-muted">
            Data hash {detail.proposal.dataHash}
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
        <section className="nb-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-display text-2xl leading-none">Resolution</h2>
            <span
              className={`nb-stamp ${
                detail.resolution.outcome === "triggered"
                  ? "bg-green text-paper-light"
                  : "bg-paper text-ink"
              }`}
            >
              {detail.resolution.outcome}
            </span>
          </div>
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div className="nb-kv">
              <dt>Method</dt>
              <dd>{detail.resolution.method}</dd>
            </div>
            <div className="nb-kv">
              <dt>Resolved at</dt>
              <dd>{formatDateTime(detail.resolution.resolvedAt)}</dd>
            </div>
            <div className="nb-kv">
              <dt>Evidence hash</dt>
              <dd className="break-all font-mono text-xs font-normal">
                {detail.resolution.evidenceHash}
              </dd>
            </div>
            <div className="nb-kv">
              <dt>Resolution tx</dt>
              <dd className="break-all font-mono text-xs font-normal">
                {detail.resolution.txHash ?? "Unknown"}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      {showResolve ? (
        <details className="nb-panel p-5 sm:p-6">
          <summary className="cursor-pointer font-bold">
            Admin fallback resolution (ops only)
          </summary>
          <div className="mt-4 border-t-2 border-ink pt-4">
            <ResolvePanel batchId={batch.id} network={detail.network} defaultSource="" />
          </div>
        </details>
      ) : null}

      <section className="nb-panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-[3px] border-ink bg-paper px-5 py-4">
          <div>
            <h2 className="font-display text-2xl leading-none">Merkle payouts</h2>
            <p className="mt-1 text-sm text-muted">{payouts.note}</p>
          </div>
          <span className={`nb-stamp ${PAYOUT_STATUS_TONES[payouts.payoutStatus]}`}>
            Payout status: {payouts.payoutStatus}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="nb-table">
            <thead>
              <tr>
                <th>Farmer</th>
                <th>Wallet</th>
                <th>Payout</th>
                <th>Leaf hash</th>
                <th>Proof</th>
                <th>Proof check</th>
                <th>Payout status</th>
              </tr>
            </thead>
            <tbody>
              {payouts.payouts.map((row) => (
                <tr key={row.enrollmentId}>
                  <td>
                    <span className="font-mono text-xs">{row.externalRef}</span>
                    <p className="mt-1 text-xs text-muted">{row.displayName}</p>
                  </td>
                  <td className="font-mono text-xs" title={row.wallet}>
                    {shortHash(row.wallet)}
                  </td>
                  <td>{formatUsdcAmount(BigInt(row.amountStroops))}</td>
                  <td className="font-mono text-xs" title={row.leafHash}>
                    {shortHash(row.leafHash)}
                  </td>
                  <td>
                    <PayoutProof row={row} />
                  </td>
                  <td>
                    <span
                      className={`nb-stamp ${
                        row.proofValid
                          ? "bg-green text-paper-light"
                          : "bg-red text-paper-light"
                      }`}
                    >
                      {row.proofValid ? "Matches root" : "Mismatch"}
                    </span>
                  </td>
                  <td>
                    <span className={`nb-stamp ${PAYOUT_STATUS_TONES[row.payoutStatus]}`}>
                      {row.payoutStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t-[3px] border-ink bg-paper p-4 text-xs text-muted">
          Claims are submitted by the keeper once the batch triggers, and chain events confirm
          each payout. Cash-out to mobile money follows confirmed claims.
        </div>
      </section>
    </div>
  );
}
