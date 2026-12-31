import Link from "next/link";
import { formatMmX100, formatUsdcFromStroops } from "@shambashield/shared";
import { BatchCreateForm } from "@/components/batches/BatchCreateForm";
import { apiFetchAuthed } from "@/lib/api-server";
import type {
  BatchListResponse,
  BatchRow,
  FarmerRow,
  OrganizationSummary,
} from "@/lib/api-types";
import { formatDateTime, shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  org: OrganizationSummary | null;
  batches: BatchRow[];
  farmers: FarmerRow[];
  network: string;
  error: string | null;
}

async function loadData(): Promise<PageData> {
  try {
    const orgs = await apiFetchAuthed<{ organizations: OrganizationSummary[] }>("/api/orgs", {
      cache: "no-store",
    });
    const org =
      orgs.organizations.find((item) => item.status === "active") ??
      orgs.organizations[0] ??
      null;
    if (org === null) {
      return { org: null, batches: [], farmers: [], network: "testnet", error: null };
    }
    const [batchResponse, farmerResponse] = await Promise.all([
      apiFetchAuthed<BatchListResponse>(`/api/batches?orgId=${encodeURIComponent(org.id)}`, {
        cache: "no-store",
      }),
      apiFetchAuthed<{ farmers: FarmerRow[] }>(`/api/farmers?orgId=${encodeURIComponent(org.id)}`, {
        cache: "no-store",
      }),
    ]);
    return {
      org,
      batches: batchResponse.batches,
      farmers: farmerResponse.farmers,
      network: batchResponse.network,
      error: null,
    };
  } catch (error) {
    return {
      org: null,
      batches: [],
      farmers: [],
      network: "testnet",
      error: error instanceof Error ? error.message : "Could not load batches.",
    };
  }
}

export default async function BatchesPage() {
  const { org, batches, farmers, network, error } = await loadData();
  const activeFarmers = farmers.filter((farmer) => farmer.status === "active");
  const gridCells = [...new Set(activeFarmers.map((farmer) => farmer.gridCellId))].sort();

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Cover batches</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create a draft batch from active farmers in one grid cell. The batch gets a Merkle
          payout preview; open it to register on Testnet with the cooperative wallet.
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        Network configured: <strong>{network}</strong>. A created batch stays in draft status
        until an org admin registers it on chain from the batch page.
      </div>

      {error !== null ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-medium">Could not load batches.</p>
          <p className="mt-1">{error}</p>
          <p className="mt-2">
            Check that PostgreSQL is running with the migration and seed, and that the API is on
            port 3001.
          </p>
        </div>
      ) : null}

      {error === null && org === null ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          No cooperative exists yet. Run{" "}
          <code className="rounded bg-white px-1">pnpm --filter @shambashield/db db:seed</code>{" "}
          to create the local demo cooperative.
        </div>
      ) : null}

      {org !== null ? (
        <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Create a batch for {org.name}</h2>
          <p className="mt-1 text-sm text-slate-600">
            Every active farmer in the selected grid cell enters the batch. The payout list is
            frozen when you create the draft.
          </p>
          <div className="mt-5">
            <BatchCreateForm orgId={org.id} gridCells={gridCells} farmers={farmers} />
          </div>
        </section>
      ) : null}

      {org !== null ? (
        <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Batches</h2>
            <span className="text-sm text-slate-600">{batches.length} created</span>
          </div>
          {batches.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              No batches yet. Import farmers, then create the first local draft batch.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Season</th>
                    <th className="py-2 pr-4">Grid cell</th>
                    <th className="py-2 pr-4">Farmers</th>
                    <th className="py-2 pr-4">Payout</th>
                    <th className="py-2 pr-4">Total liability</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((batch) => (
                    <tr key={batch.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-3 pr-4">
                        <Link
                          href={`/batches/${batch.id}`}
                          className="font-medium text-emerald-900 underline decoration-emerald-300 underline-offset-2"
                        >
                          {batch.seasonName}
                        </Link>
                        <p className="font-mono text-xs text-slate-500">
                          threshold {formatMmX100(batch.thresholdMmX100)} mm
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs">{batch.gridCellId}</td>
                      <td className="py-3 pr-4">{batch.enrollmentCount}</td>
                      <td className="py-3 pr-4">
                        {formatUsdcFromStroops(BigInt(batch.payoutAmountStroops))} USDC
                      </td>
                      <td className="py-3 pr-4">
                        {formatUsdcFromStroops(BigInt(batch.totalLiabilityStroops))} USDC
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                          {batch.status}
                          {batch.onchainBatchId === null
                            ? " · local"
                            : ` · #${batch.onchainBatchId}`}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        {formatDateTime(batch.createdAt)}
                        <p className="font-mono text-[11px] text-slate-400">
                          {batch.merkleRoot === null ? "no root" : shortHash(batch.merkleRoot)}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
