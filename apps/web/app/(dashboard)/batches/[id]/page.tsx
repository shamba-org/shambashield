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
import { getSession } from "@/lib/session";
import { ChallengePanel } from "@/components/batches/ChallengePanel";
import { DiscardDraftButton } from "@/components/batches/DiscardDraftButton";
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
      <summary className="cursor-pointer font-semibold text-blue">Proof</summary>
      {row.proof.length === 0 ? (
        <p className="mt-1 text-muted">Single-leaf tree. No extra hashes.</p>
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

function statusBanner(status: string, onchainBatchId: string | null) {
  if (status === "draft" && onchainBatchId === null) {
    return {
      tone: "nb-alert-warning",
      title: "Local draft. Not registered on Testnet yet.",
      body: "Register it below with the cooperative wallet.",
    };
  }
  if (status === "pending_chain") {
    return {
      tone: "nb-alert-info",
      title: "Registration submitted. Waiting for chain sync.",
      body: "Reload in a minute to see the on-chain batch ID.",
    };
  }
  if (status === "triggered") {
    return {
      tone: "nb-alert-success",
      title: "Triggered. Payouts are due.",
      body: "The keeper submits claims and chain events confirm each payout.",
    };
  }
  if (status === "expired") {
    return {
      tone: "nb-alert",
      title: "Expired. No payouts are due.",
      body: "Rain stayed above the payout line.",
    };
  }
  if (status === "disputed") {
    return {
      tone: "nb-alert-danger",
      title: "Disputed by the cooperative.",
      body: "An admin resolution settles the batch.",
    };
  }
  return {
    tone: "nb-alert-info",
    title: `Registered on Testnet as batch ${onchainBatchId ?? "..."}.`,
    body: "Weather evaluation and payouts run from here.",
  };
}

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [{ detail, payouts, settlementAddress, error }, session] = await Promise.all([
    loadData(id),
    getSession(),
  ]);
  const readOnly = session?.readOnly === true;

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
  const banner = statusBanner(batch.status, batch.onchainBatchId);
  const challengeOpen =
    detail.proposal !== null &&
    detail.proposal.status === "proposed" &&
    detail.proposal.challengeDeadline !== null &&
    new Date(detail.proposal.challengeDeadline).getTime() > Date.now();
  const showResolve = batch.onchainBatchId !== null && detail.resolution === null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b-[3px] border-ink pb-4">
        <div>
          <Link href="/batches" className="nb-link text-sm">
            Back to batches
          </Link>
          <h1 className="mt-2 font-display text-4xl leading-none sm:text-5xl">
            {batch.seasonName}
          </h1>
          <p className="mt-2 font-mono text-xs text-muted">
            {batch.gridCellId} · {batch.timezone}
          </p>
        </div>
        <span className={`nb-stamp ${BATCH_STATUS_TONES[batch.status] ?? "bg-paper text-ink"}`}>
          {batch.status}
          {batch.onchainBatchId === null ? " / local" : ` / #${batch.onchainBatchId}`}
        </span>
      </div>

      <div className={`${banner.tone} text-sm`}>
        <p className="font-bold">{banner.title}</p>
        <p className="mt-1">{banner.body}</p>
      </div>

      {readOnly ? (
        <div className="nb-alert nb-alert-info">
          This shared demo session is read-only. You can inspect this batch and its proofs, but any
          change is disabled.
        </div>
      ) : null}

      {!readOnly && batch.status === "draft" && batch.onchainBatchId === null ? (
        <>
          <section className="nb-panel flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
            <div className="min-w-0">
              <h2 className="font-display text-2xl leading-none">Discard local draft</h2>
              <p className="mt-1 text-sm text-muted">
                Remove this draft from the demo database. Nothing is sent to Testnet. This cannot be
                undone.
              </p>
            </div>
            <DiscardDraftButton batchId={batch.id} seasonName={batch.seasonName} />
          </section>
          <RegisterBatchPanel
            batchId={batch.id}
            network={detail.network}
            defaultSource={settlementAddress}
          />
        </>
      ) : null}

      <section className="nb-panel p-5 sm:p-6">
        <h2 className="font-display text-2xl leading-none">Batch terms</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div className="nb-kv">
            <dt>Trigger rule</dt>
            <dd>Rain below {formatMmX100(batch.thresholdMmX100)} mm</dd>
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
            <dt>Evaluation date</dt>
            <dd>{formatDateTime(batch.evaluationAt)}</dd>
          </div>
          <div className="nb-kv">
            <dt>On-chain batch</dt>
            <dd>{batch.onchainBatchId === null ? "Not registered" : `#${batch.onchainBatchId}`}</dd>
          </div>
        </dl>
        <details className="mt-4 text-xs">
          <summary className="cursor-pointer font-semibold text-blue">Technical details</summary>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="nb-kv">
              <dt>Season start</dt>
              <dd>{formatDateTime(batch.seasonStart)}</dd>
            </div>
            <div className="nb-kv">
              <dt>Season end</dt>
              <dd>{formatDateTime(batch.seasonEnd)}</dd>
            </div>
            <div className="nb-kv">
              <dt>Premium</dt>
              <dd>{formatUsdcAmount(BigInt(batch.premiumStroops))}</dd>
            </div>
            <div className="nb-kv">
              <dt>Created</dt>
              <dd>{formatDateTime(batch.createdAt)}</dd>
            </div>
            <div className="nb-kv">
              <dt>Transaction hash</dt>
              <dd className="break-all font-mono text-xs font-normal">
                {batch.txHash === null ? "None" : batch.txHash}
              </dd>
            </div>
            <div className="nb-kv">
              <dt>Merkle root</dt>
              <dd className="break-all font-mono text-xs font-normal">
                {batch.merkleRoot ?? "None"}
              </dd>
            </div>
          </dl>
        </details>
      </section>

      {detail.proposal !== null ? (
        <section className="nb-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-display text-2xl leading-none">Rainfall observation</h2>
            <span className="nb-stamp bg-blue text-paper-light">{detail.proposal.status}</span>
          </div>
          <div className="mt-4">
            <RainGauge
              thresholdMmX100={batch.thresholdMmX100}
              observedMmX100={detail.proposal.rainfallMmX100}
            />
          </div>
          <p className="mt-3 text-xs text-muted">
            Observed {formatDateTime(detail.proposal.observedAt)}
            {detail.proposal.challengeDeadline
              ? ` · challenge deadline ${formatDateTime(detail.proposal.challengeDeadline)}`
              : ""}
          </p>
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer font-semibold text-blue">Technical details</summary>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="nb-kv">
                <dt>Proposal tx</dt>
                <dd className="break-all font-mono text-xs font-normal">
                  {detail.proposal.txHash ?? "Not submitted yet"}
                </dd>
              </div>
              <div className="nb-kv">
                <dt>Data hash</dt>
                <dd className="break-all font-mono text-xs font-normal">
                  {detail.proposal.dataHash}
                </dd>
              </div>
            </dl>
          </details>
        </section>
      ) : null}

      {!readOnly && challengeOpen ? (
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
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div className="nb-kv">
              <dt>Method</dt>
              <dd>{detail.resolution.method}</dd>
            </div>
            <div className="nb-kv">
              <dt>Resolved at</dt>
              <dd>{formatDateTime(detail.resolution.resolvedAt)}</dd>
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

      {!readOnly && showResolve ? (
        <details className="nb-panel p-5 sm:p-6">
          <summary className="cursor-pointer font-bold">Admin resolution (ops only)</summary>
          <div className="mt-4 border-t-2 border-ink pt-4">
            <ResolvePanel batchId={batch.id} network={detail.network} defaultSource="" />
          </div>
        </details>
      ) : null}

      <section className="nb-panel overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-[3px] border-ink bg-paper px-5 py-3">
          <h2 className="font-display text-2xl leading-none">Merkle payouts</h2>
          <span className={`nb-stamp ${PAYOUT_STATUS_TONES[payouts.payoutStatus]}`}>
            {payouts.payoutStatus}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="nb-table">
            <thead>
              <tr>
                <th>Farmer</th>
                <th>Wallet</th>
                <th>Payout</th>
                <th>Proof check</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {payouts.payouts.map((row) => (
                <tr key={row.enrollmentId}>
                  <td data-label="Farmer">
                    <span className="font-mono text-xs">{row.externalRef}</span>
                    <p className="mt-1 text-xs text-muted">{row.displayName}</p>
                  </td>
                  <td data-label="Wallet" className="font-mono text-xs" title={row.wallet}>
                    {shortHash(row.wallet)}
                  </td>
                  <td data-label="Payout">{formatUsdcAmount(BigInt(row.amountStroops))}</td>
                  <td data-label="Proof check">
                    <span
                      className={`nb-stamp ${
                        row.proofValid ? "bg-green text-paper-light" : "bg-red text-paper-light"
                      }`}
                    >
                      {row.proofValid ? "Matches root" : "Mismatch"}
                    </span>
                    <div className="mt-1">
                      <PayoutProof row={row} />
                    </div>
                  </td>
                  <td data-label="Status">
                    <span className={`nb-stamp ${PAYOUT_STATUS_TONES[row.payoutStatus]}`}>
                      {row.payoutStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {payouts.payouts.length === 0 ? (
          <p className="p-5 text-sm text-muted">No enrollments in this batch.</p>
        ) : null}
      </section>
    </div>
  );
}
