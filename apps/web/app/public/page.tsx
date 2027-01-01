import Link from "next/link";
import { PublicHeader } from "@/components/ui/PublicHeader";
import { apiFetch } from "@/lib/api-client";
import type { PublicBatchesResponse, PublicSummaryResponse } from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  summary: PublicSummaryResponse | null;
  batches: PublicBatchesResponse | null;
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

async function loadData(): Promise<PageData> {
  try {
    const [summary, batches] = await Promise.all([
      apiFetch<PublicSummaryResponse>("/api/public/summary", { cache: "no-store" }),
      apiFetch<PublicBatchesResponse>("/api/public/batches?limit=25", { cache: "no-store" }),
    ]);
    return { summary, batches, error: null };
  } catch (error) {
    return {
      summary: null,
      batches: null,
      error: error instanceof Error ? error.message : "Could not load public data.",
    };
  }
}

export default async function PublicPage() {
  const { summary, batches, error } = await loadData();

  if (summary === null || batches === null) {
    return (
      <div className="min-h-screen">
        <PublicHeader />
        <main className="mx-auto max-w-6xl space-y-5 px-5 py-8 sm:px-6 sm:py-10">
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Public ledger</h1>
          <div className="nb-alert nb-alert-danger" role="alert">
            {error ?? "Could not load public data."}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <PublicHeader network={summary.network} />

      <main className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-6 sm:py-10">
        <div className="border-b-[3px] border-ink pb-4">
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Public ledger</h1>
          <p className="mt-2 text-sm text-muted">
            Batches, rainfall, and payouts on {summary.network}. No farmer names.
          </p>
        </div>

        <section className="nb-stat-strip" aria-label="Public totals">
          <div className="nb-stat-cell">
            <p className="font-mono text-xs text-muted">Cover batches</p>
            <p className="mt-2 font-display text-4xl leading-none">{summary.batches.total}</p>
          </div>
          <div className="nb-stat-cell">
            <p className="font-mono text-xs text-muted">Farmers covered</p>
            <p className="mt-2 font-display text-4xl leading-none">{summary.farmersCovered}</p>
          </div>
          <div className="nb-stat-cell">
            <p className="font-mono text-xs text-muted">Paid out</p>
            <p className="mt-2 font-display text-4xl leading-none">
              {formatUsdcAmount(BigInt(summary.totalPaidStroops))}
            </p>
          </div>
          <div className="nb-stat-cell">
            <p className="font-mono text-xs text-muted">Cover liability</p>
            <p className="mt-2 font-display text-4xl leading-none">
              {formatUsdcAmount(BigInt(summary.totalLiabilityStroops))}
            </p>
          </div>
        </section>

        <section className="nb-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-ink bg-paper px-5 py-3">
            <h2 className="font-display text-3xl leading-none">Batches</h2>
            <span className="nb-stamp bg-yellow">{batches.batches.length} listed</span>
          </div>
          {batches.batches.length === 0 ? (
            <p className="p-5 text-sm text-muted">No batches published yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="nb-table">
                <thead>
                  <tr>
                    <th>Season</th>
                    <th>Status</th>
                    <th>Farmers</th>
                    <th>Payout each</th>
                    <th>Evaluation</th>
                    <th>On-chain</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.batches.map((batch) => (
                    <tr key={batch.id}>
                      <td data-label="Season">
                        <Link href={`/public/batches/${batch.id}`} className="nb-link">
                          {batch.seasonName}
                        </Link>
                      </td>
                      <td data-label="Status">
                        <span className={`nb-stamp ${STATUS_TONES[batch.status] ?? "bg-paper text-ink"}`}>
                          {batch.status}
                        </span>
                      </td>
                      <td data-label="Farmers">{batch.enrollmentCount}</td>
                      <td data-label="Payout each">
                        {formatUsdcAmount(BigInt(batch.payoutAmountStroops))}
                      </td>
                      <td data-label="Evaluation" className="text-xs">
                        {formatDateTime(batch.evaluationAt)}
                      </td>
                      <td data-label="On-chain" className="font-mono text-xs">
                        {batch.onchainBatchId === null ? "-" : `#${batch.onchainBatchId}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
