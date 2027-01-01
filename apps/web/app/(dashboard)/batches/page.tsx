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
import { getSession } from "@/lib/session";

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
  const [{ org, batches, farmers, network, error }, session] = await Promise.all([
    loadData(),
    getSession(),
  ]);
  const readOnly = session?.readOnly === true;
  const activeFarmers = farmers.filter((farmer) => farmer.status === "active");
  const gridCells = [...new Set(activeFarmers.map((farmer) => farmer.gridCellId))].sort();

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b-[3px] border-ink pb-4">
        <div>
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Cover batches</h1>
          <p className="mt-2 text-sm text-muted">
            Create a batch, then register it on Testnet with the cooperative wallet.
          </p>
        </div>
        <span className="nb-stamp bg-yellow">Network {network}</span>
      </div>

      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          <p className="font-bold">Could not load batches.</p>
          <p className="mt-1">Reload the page in a moment.</p>
        </div>
      ) : null}

      {error === null && org === null ? (
        <div className="nb-alert nb-alert-warning">No cooperative found for this account.</div>
      ) : null}

      {org !== null && readOnly ? (
        <div className="nb-alert nb-alert-info">
          This shared demo session is read-only. You can open batches and inspect proofs, but you
          cannot create or change records.
        </div>
      ) : null}

      {org !== null && !readOnly ? (
        <section className="nb-panel p-5 sm:p-6">
          <h2 className="font-display text-2xl leading-none">New batch</h2>
          <p className="mt-1 text-xs text-muted">
            Every active farmer in the grid cell joins the batch. Fake Testnet data only.
          </p>
          <div className="mt-4">
            <BatchCreateForm orgId={org.id} gridCells={gridCells} farmers={farmers} />
          </div>
        </section>
      ) : null}

      {org !== null ? (
        <section className="nb-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-ink bg-paper px-5 py-3">
            <h2 className="font-display text-2xl leading-none">Batches</h2>
            <span className="nb-stamp bg-paper-light">{batches.length} total</span>
          </div>
          {batches.length === 0 ? (
            <p className="p-5 text-sm text-muted">
              No batches yet. Import farmers, then create the first batch.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="nb-table">
                <thead>
                  <tr>
                    <th>Season</th>
                    <th>Farmers</th>
                    <th>Payout each</th>
                    <th>Total liability</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((batch) => (
                    <tr key={batch.id}>
                      <td data-label="Season">
                        <Link href={`/batches/${batch.id}`} className="nb-link">
                          {batch.seasonName}
                        </Link>
                        <p className="mt-1 font-mono text-xs text-muted">
                          {batch.gridCellId} · below {formatMmX100(batch.thresholdMmX100)} mm
                        </p>
                      </td>
                      <td data-label="Farmers">{batch.enrollmentCount}</td>
                      <td data-label="Payout each">
                        {formatUsdcFromStroops(BigInt(batch.payoutAmountStroops))} USDC
                      </td>
                      <td data-label="Total liability">
                        {formatUsdcFromStroops(BigInt(batch.totalLiabilityStroops))} USDC
                      </td>
                      <td data-label="Status">
                        <span className={`nb-stamp ${STATUS_TONES[batch.status] ?? "bg-paper text-ink"}`}>
                          {batch.status}
                          {batch.onchainBatchId === null
                            ? " / local"
                            : ` / #${batch.onchainBatchId}`}
                        </span>
                      </td>
                      <td data-label="Created" className="text-xs text-muted">
                        {formatDateTime(batch.createdAt)}
                        <p className="mt-1 font-mono text-[11px]">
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
