import Link from "next/link";
import { PublicHeader } from "@/components/ui/PublicHeader";
import { RainGauge } from "@/components/ui/RainGauge";
import { apiFetch } from "@/lib/api-client";
import type { PublicBatchDetailRow } from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  batch: PublicBatchDetailRow | null;
  network: string;
  error: string | null;
}

const STATUS_TONES: Record<string, string> = {
  triggered: "bg-green text-paper-light",
  expired: "bg-paper text-ink",
  disputed: "bg-red text-paper-light",
  active: "bg-blue text-paper-light",
  trigger_proposed: "bg-yellow text-ink",
  pending_chain: "bg-blue text-paper-light",
  draft: "bg-yellow text-ink",
  chain_failed: "bg-red text-paper-light",
};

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
      <div className="min-h-screen">
        <PublicHeader />
        <main className="mx-auto max-w-6xl space-y-5 px-5 py-8 sm:px-6 sm:py-10">
          <Link href="/public" className="nb-link text-sm">
            Back to public ledger
          </Link>
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Batch</h1>
          <div className="nb-alert nb-alert-danger" role="alert">
            {error ?? "Batch not found."}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <PublicHeader network={network} />

      <main className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-6 sm:py-10">
        <div>
          <Link href="/public" className="nb-link text-sm">
            Back to public ledger
          </Link>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-4xl leading-none sm:text-5xl">
                {batch.seasonName}
              </h1>
              <p className="mt-2 text-sm text-muted">Public record on {network}.</p>
            </div>
            <span className={`nb-stamp ${STATUS_TONES[batch.status] ?? "bg-paper text-ink"}`}>
              {batch.status}
            </span>
          </div>
        </div>

        <section className="nb-panel p-5 sm:p-6">
          <h2 className="font-display text-2xl leading-none">Cover terms</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div className="nb-kv">
              <dt>Farmers enrolled</dt>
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
              <dt>Pays when rain is below</dt>
              <dd>{formatMm(batch.thresholdMmX100)}</dd>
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
          <div className="mt-5">
            <RainGauge
              thresholdMmX100={batch.thresholdMmX100}
              observedMmX100={batch.proposal?.rainfallMmX100 ?? null}
            />
          </div>
          <details className="mt-4 text-xs">
            <summary className="cursor-pointer font-semibold text-blue">Technical details</summary>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="nb-kv">
                <dt>Merkle root</dt>
                <dd className="font-mono text-xs font-normal">{batch.merkleRoot ?? "None"}</dd>
              </div>
              <div className="nb-kv">
                <dt>Observation transaction</dt>
                <dd className="font-mono text-xs font-normal">
                  {batch.proposal?.txHash ?? "None"}
                </dd>
              </div>
              <div className="nb-kv">
                <dt>Challenge deadline</dt>
                <dd>
                  {batch.proposal?.challengeDeadline
                    ? formatDateTime(batch.proposal.challengeDeadline)
                    : "None"}
                </dd>
              </div>
              <div className="nb-kv">
                <dt>Resolution transaction</dt>
                <dd className="font-mono text-xs font-normal">
                  {batch.resolution?.txHash ?? "None"}
                </dd>
              </div>
            </dl>
          </details>
        </section>

        <section className="nb-panel p-5 sm:p-6">
          <h2 className="font-display text-2xl leading-none">Outcome</h2>
          {batch.proposal === null && batch.resolution === null ? (
            <p className="mt-3 text-sm text-muted">No oracle observation yet.</p>
          ) : (
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              {batch.proposal !== null ? (
                <>
                  <div className="nb-kv">
                    <dt>Observed rain</dt>
                    <dd>{formatMm(batch.proposal.rainfallMmX100)}</dd>
                  </div>
                  <div className="nb-kv">
                    <dt>Observed at</dt>
                    <dd>{formatDateTime(batch.proposal.observedAt)}</dd>
                  </div>
                </>
              ) : null}
              {batch.resolution !== null ? (
                <>
                  <div className="nb-kv">
                    <dt>Result</dt>
                    <dd>{batch.resolution.outcome}</dd>
                  </div>
                  <div className="nb-kv">
                    <dt>Resolved at</dt>
                    <dd>{formatDateTime(batch.resolution.resolvedAt)}</dd>
                  </div>
                </>
              ) : null}
            </dl>
          )}
        </section>
      </main>
    </div>
  );
}
