import Link from "next/link";
import { FarmerImportForm } from "@/components/farmers/FarmerImportForm";
import { apiFetchAuthed } from "@/lib/api-server";
import type { FarmerRow, OrganizationSummary } from "@/lib/api-types";
import { shortHash } from "@/lib/format";

export const dynamic = "force-dynamic";

interface PageData {
  org: OrganizationSummary | null;
  farmers: FarmerRow[];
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
      return { org: null, farmers: [], error: null };
    }
    const response = await apiFetchAuthed<{ farmers: FarmerRow[] }>(
      `/api/farmers?orgId=${encodeURIComponent(org.id)}`,
      { cache: "no-store" },
    );
    return { org, farmers: response.farmers, error: null };
  } catch (error) {
    return {
      org: null,
      farmers: [],
      error: error instanceof Error ? error.message : "Could not load farmers.",
    };
  }
}

export default async function FarmersPage() {
  const { org, farmers, error } = await loadData();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-6 sm:py-10">
      <div className="border-b-[3px] border-ink pb-5">
        <h1 className="font-display text-4xl leading-none sm:text-5xl">Farmers</h1>
        <p className="mt-3 max-w-2xl text-sm text-muted">
          Import fake farmer records from CSV. Names and phone numbers are encrypted at rest.
          Payroll wallets are stored as active payout accounts.
        </p>
      </div>

      <div className="nb-alert nb-alert-info">
        Signed-in cooperative members only. Use fake data from{" "}
        <a
          href="/farmers.csv"
          download="farmers.csv"
          className="nb-link font-semibold underline"
        >
          Download farmers.csv
        </a>
        . Do not upload real farmer data.
      </div>

      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          <p className="font-bold">Could not load the cooperative data.</p>
          <p className="mt-1">{error}</p>
          <p className="mt-2">
            Start PostgreSQL, run{" "}
            <code className="border-2 border-ink bg-paper-light px-1 font-mono text-xs">
              pnpm --filter @shambashield/db db:migrate
            </code>{" "}
            and{" "}
            <code className="border-2 border-ink bg-paper-light px-1 font-mono text-xs">
              pnpm --filter @shambashield/db db:seed
            </code>
            , then start the API on port 3001.
          </p>
        </div>
      ) : null}

      {error === null && org === null ? (
        <div className="nb-alert nb-alert-warning">
          No cooperative exists yet. Run{" "}
          <code className="border-2 border-ink bg-paper-light px-1 font-mono text-xs">
            pnpm --filter @shambashield/db db:seed
          </code>{" "}
          to create the local demo cooperative, then reload this page.
        </div>
      ) : null}

      {org !== null ? (
        <>
          <section className="nb-panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl leading-none">{org.name}</h2>
                <p className="mt-2 text-sm text-muted">
                  {org.region}, {org.country}. Settlement wallet{" "}
                  <span className="font-mono text-xs text-ink">{org.settlementAddress}</span>
                </p>
              </div>
              <span className="nb-stamp bg-green text-paper-light">{org.status}</span>
            </div>
            <div className="mt-6 border-t-2 border-ink pt-5">
              <h3 className="font-bold">Import farmers from CSV</h3>
              <p className="mt-1 text-xs text-muted">
                Required columns: external_ref, full_name, phone, lat, lon, payout_address,
                payout_provider, consent_version, consent_language, consent_method,
                consent_captured_at.
              </p>
              <div className="mt-4">
                <FarmerImportForm orgId={org.id} />
              </div>
            </div>
          </section>

          <section className="nb-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-ink bg-paper px-5 py-4">
              <h2 className="font-display text-2xl leading-none">Imported farmers</h2>
              <span className="nb-stamp bg-paper-light">{farmers.length} records</span>
            </div>
            {farmers.length === 0 ? (
              <p className="p-5 text-sm text-muted">
                No farmers imported yet. Upload{" "}
                <a
                  href="/farmers.csv"
                  download="farmers.csv"
                  className="nb-link font-semibold underline"
                >
                  farmers.csv
                </a>{" "}
                to add five fake farmers in one grid cell.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="nb-table">
                  <thead>
                    <tr>
                      <th>Ref</th>
                      <th>Farmer</th>
                      <th>Phone</th>
                      <th>Grid cell</th>
                      <th>Payout wallet</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {farmers.map((farmer) => (
                      <tr key={farmer.id}>
                        <td className="font-mono text-xs">{farmer.externalRef}</td>
                        <td>{farmer.displayName}</td>
                        <td className="font-mono text-xs">{farmer.maskedPhone}</td>
                        <td className="font-mono text-xs">{farmer.gridCellId}</td>
                        <td className="font-mono text-xs" title={farmer.payoutAddress}>
                          {shortHash(farmer.payoutAddress)}
                        </td>
                        <td>
                          <span className="nb-stamp bg-green text-paper-light">
                            {farmer.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div>
            <Link href="/batches" className="nb-button">
              Go to batches
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
