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
          <h1 className="font-display text-4xl leading-none sm:text-5xl">
            ShambaShield transparency
          </h1>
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
        <section className="nb-panel overflow-hidden">
          <div className="grid lg:grid-cols-[1.2fr_0.8fr]">
            <div className="p-6 sm:p-10">
              <p className="font-mono text-sm text-blue">
                Satellite-triggered drought cover on Stellar
              </p>
              <h1 className="mt-3 font-display text-5xl leading-[0.88] sm:text-6xl lg:text-7xl">
                ShambaShield transparency
              </h1>
              <p className="mt-5 max-w-xl text-base text-muted">
                Open figures for satellite-triggered drought cover on {summary.network}. No
                accounts, no farmer data. Aggregates and batch records only.
              </p>
            </div>

            <div className="border-t-[3px] border-ink bg-yellow p-6 sm:p-8 lg:border-l-[3px] lg:border-t-0">
              <p className="font-mono text-xs">How a payout starts</p>
              <p className="mt-2 font-display text-3xl leading-none">
                Season rain below the agreed line.
              </p>
              <div className="mt-5 border-2 border-ink bg-paper-light p-4">
                <div className="flex items-end justify-between font-mono text-[11px] text-muted">
                  <span>0 mm</span>
                  <span>agreed line</span>
                </div>
                <div className="relative mt-2 h-8 border-2 border-ink bg-paper">
                  <div className="h-full w-[38%] bg-blue" />
                  <div className="absolute inset-y-[-5px] left-[70%] w-[3px] bg-ink" />
                </div>
                <p className="mt-3 text-xs text-muted">
                  When the season total lands left of the line, the contract pays every enrolled
                  farmer. Nobody fills a claim form.
                </p>
              </div>
              <span className="nb-hero-stamp mt-6 inline-block border-[3px] border-ink bg-ink px-4 py-2 font-display text-lg leading-none text-paper-light shadow-[5px_5px_0_0_#fffdf7]">
                The contract decides
              </span>
            </div>
          </div>
        </section>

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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-ink bg-paper px-5 py-4">
            <div>
              <h2 className="font-display text-3xl leading-none">Batches</h2>
              <p className="mt-1 text-sm text-muted">Every cover batch and its on-chain record.</p>
            </div>
            <span className="nb-stamp bg-yellow">{batches.batches.length} listed</span>
          </div>
          {batches.batches.length === 0 ? (
            <p className="p-5 text-sm text-muted">
              No batches published yet. Cooperative batches appear here once created.
            </p>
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
                      <td>
                        <Link href={`/public/batches/${batch.id}`} className="nb-link">
                          {batch.seasonName}
                        </Link>
                      </td>
                      <td>
                        <span
                          className={`nb-stamp ${STATUS_TONES[batch.status] ?? "bg-paper text-ink"}`}
                        >
                          {batch.status}
                        </span>
                      </td>
                      <td>{batch.enrollmentCount}</td>
                      <td>{formatUsdcAmount(BigInt(batch.payoutAmountStroops))}</td>
                      <td className="text-xs">{formatDateTime(batch.evaluationAt)}</td>
                      <td className="font-mono text-xs">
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
