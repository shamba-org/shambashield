import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import type { PublicBatchesResponse, PublicSummaryResponse } from "@/lib/api-types";
import { formatDateTime, formatUsdcAmount } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  summary: PublicSummaryResponse | null;
  batches: PublicBatchesResponse | null;
  error: string | null;
}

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
      <div className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">ShambaShield transparency</h1>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {error ?? "Could not load public data."}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div>
        <Link href="/sign-in" className="text-sm text-emerald-800 underline">
          Cooperative sign-in →
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          ShambaShield transparency
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Open figures for satellite-triggered drought cover on {summary.network}. No accounts,
          no farmer data — aggregates and batch records only.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-emerald-900/10 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Cover batches</p>
          <p className="mt-1 text-2xl font-semibold">{summary.batches.total}</p>
        </div>
        <div className="rounded-xl border border-emerald-900/10 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Farmers covered</p>
          <p className="mt-1 text-2xl font-semibold">{summary.farmersCovered}</p>
        </div>
        <div className="rounded-xl border border-emerald-900/10 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Paid out</p>
          <p className="mt-1 text-2xl font-semibold">
            {formatUsdcAmount(BigInt(summary.totalPaidStroops))}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-900/10 bg-white p-4">
          <p className="text-xs uppercase tracking-wide text-slate-500">Cover liability</p>
          <p className="mt-1 text-2xl font-semibold">
            {formatUsdcAmount(BigInt(summary.totalLiabilityStroops))}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Batches</h2>
        {batches.batches.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            No batches published yet. Cooperative batches appear here once created.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Season</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Farmers</th>
                  <th className="py-2 pr-4">Payout each</th>
                  <th className="py-2 pr-4">Evaluation</th>
                  <th className="py-2">On-chain</th>
                </tr>
              </thead>
              <tbody>
                {batches.batches.map((batch) => (
                  <tr key={batch.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-3 pr-4">
                      <Link
                        href={`/public/batches/${batch.id}`}
                        className="font-medium text-emerald-800 underline"
                      >
                        {batch.seasonName}
                      </Link>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                        {batch.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4">{batch.enrollmentCount}</td>
                    <td className="py-3 pr-4">
                      {formatUsdcAmount(BigInt(batch.payoutAmountStroops))}
                    </td>
                    <td className="py-3 pr-4 text-xs">{formatDateTime(batch.evaluationAt)}</td>
                    <td className="py-3 font-mono text-xs">
                      {batch.onchainBatchId === null ? "—" : `#${batch.onchainBatchId}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
