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

const STATUS_TONES: Record<string, string> = {
  draft: "bg-yellow text-ink",
  pending_chain: "bg-blue text-paper-light",
  active: "bg-blue text-paper-light",
  trigger_proposed: "bg-yellow text-ink",
  triggered: "bg-green text-paper-light",
  expired: "bg-paper text-ink",
  disputed: "bg-red text-paper-light",
  chain_failed: "bg-red text-paper-light",
};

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
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-[3px] border-ink pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Cover batches</h1>
          <p className="mt-3 text-sm text-muted">
            Create a draft batch from active farmers in one grid cell. The batch gets a Merkle
            payout preview; open it to register on Testnet with the cooperative wallet.
          </p>
        </div>
        <span className="nb-stamp bg-yellow">Network {network}</span>
      </div>

      <div className="nb-alert nb-alert-warning">
        Network configured: <strong>{network}</strong>. A created batch stays in draft status
        until an org admin registers it on chain from the batch page.
      </div>

      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          <p className="font-bold">Could not load batches.</p>
          <p className="mt-1">{error}</p>
          <p className="mt-2">
            Check that PostgreSQL is running with the migration and seed, and that the API is on
            port 3001.
          </p>
        </div>
      ) : null}

      {error === null && org === null ? (
        <div className="nb-alert nb-alert-warning">
          No cooperative exists yet. Run{" "}
          <code className="border-2 border-ink bg-paper-light px-1 font-mono text-xs">
            pnpm --filter @shambashield/db db:seed
          </code>{" "}
          to create the local demo cooperative.
        </div>
      ) : null}

      {org !== null ? (
        <section className="nb-panel p-5 sm:p-6">
          <h2 className="font-display text-2xl leading-none">Create a batch for {org.name}</h2>
          <p className="mt-2 text-sm text-muted">
            Every active farmer in the selected grid cell enters the batch. The payout list is
            frozen when you create the draft.
          </p>
          <div className="mt-5">
            <BatchCreateForm orgId={org.id} gridCells={gridCells} farmers={farmers} />
          </div>
        </section>
      ) : null}

      {org !== null ? (
        <section className="nb-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-ink bg-paper px-5 py-4">
            <h2 className="font-display text-2xl leading-none">Batches</h2>
            <span className="nb-stamp bg-paper-light">{batches.length} created</span>
          </div>
          {batches.length === 0 ? (
            <p className="p-5 text-sm text-muted">
              No batches yet. Import farmers, then create the first local draft batch.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="nb-table">
                <thead>
                  <tr>
                    <th>Season</th>
                    <th>Grid cell</th>
                    <th>Farmers</th>
                    <th>Payout</th>
                    <th>Total liability</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((batch) => (
                    <tr key={batch.id}>
                      <td>
                        <Link href={`/batches/${batch.id}`} className="nb-link">
                          {batch.seasonName}
                        </Link>
                        <p className="mt-1 font-mono text-xs text-muted">
                          threshold {formatMmX100(batch.thresholdMmX100)} mm
                        </p>
                      </td>
                      <td className="font-mono text-xs">{batch.gridCellId}</td>
                      <td>{batch.enrollmentCount}</td>
                      <td>{formatUsdcFromStroops(BigInt(batch.payoutAmountStroops))} USDC</td>
                      <td>{formatUsdcFromStroops(BigInt(batch.totalLiabilityStroops))} USDC</td>
                      <td>
                        <span className={`nb-stamp ${STATUS_TONES[batch.status] ?? "bg-paper text-ink"}`}>
                          {batch.status}
                          {batch.onchainBatchId === null
                            ? " / local"
                            : ` / #${batch.onchainBatchId}`}
                        </span>
                      </td>
                      <td className="text-xs text-muted">
                        {formatDateTime(batch.createdAt)}
                        <p className="mt-1 font-mono text-[11px] text-muted">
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
