import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FarmerImportForm } from "@/components/farmers/FarmerImportForm";
import { apiFetchAuthed } from "@/lib/api-server";
import type { FarmerRow, OrganizationSummary } from "@/lib/api-types";
import { shortHash } from "@/lib/format";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

interface PageData {
  org: OrganizationSummary | null;
  farmers: FarmerRow[];
  sampleCsv: string;
  error: string | null;
}

async function loadSampleCsv(): Promise<string> {
  try {
    return await readFile(join(process.cwd(), "public", "farmers.csv"), "utf8");
  } catch {
    return "";
  }
}

async function loadData(): Promise<PageData> {
  const sampleCsv = await loadSampleCsv();
  try {
    const orgs = await apiFetchAuthed<{ organizations: OrganizationSummary[] }>("/api/orgs", {
      cache: "no-store",
    });
    const org =
      orgs.organizations.find((item) => item.status === "active") ??
      orgs.organizations[0] ??
      null;
    if (org === null) {
      return { org: null, farmers: [], sampleCsv, error: null };
    }
    const response = await apiFetchAuthed<{ farmers: FarmerRow[] }>(
      `/api/farmers?orgId=${encodeURIComponent(org.id)}`,
      { cache: "no-store" },
    );
    return { org, farmers: response.farmers, sampleCsv, error: null };
  } catch (error) {
    return {
      org: null,
      farmers: [],
      sampleCsv,
      error: error instanceof Error ? error.message : "Could not load farmers.",
    };
  }
}

export default async function FarmersPage() {
  const [{ org, farmers, sampleCsv, error }, session] = await Promise.all([
    loadData(),
    getSession(),
  ]);
  const readOnly = session?.readOnly === true;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-6 sm:py-10">
      <div className="border-b-[3px] border-ink pb-4">
        <h1 className="font-display text-4xl leading-none sm:text-5xl">Farmers</h1>
        <p className="mt-2 text-sm text-muted">
          Import fake farmer records. Names and phone numbers are encrypted. Fake data only.
        </p>
      </div>

      {error !== null ? (
        <div className="nb-alert nb-alert-danger" role="alert">
          <p className="font-bold">Could not load farmers.</p>
          <p className="mt-1">Reload the page in a moment.</p>
        </div>
      ) : null}

      {error === null && org === null ? (
        <div className="nb-alert nb-alert-warning">No cooperative found for this account.</div>
      ) : null}

      {org !== null ? (
        <>
          <section className="nb-panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl leading-none">{org.name}</h2>
                <p className="mt-1 text-xs text-muted">
                  {org.region}, {org.country}
                </p>
              </div>
              <span className="nb-stamp bg-green text-paper-light">{org.status}</span>
            </div>
            <div className="mt-5 border-t-2 border-ink pt-4">
              <h3 className="font-bold">Import demo farmers</h3>
              {readOnly ? (
                <p className="mt-1 text-sm text-muted">
                  This shared demo session is read-only. Sign in with your own account to import
                  farmers.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-xs text-muted">
                    The sample file is loaded. One click adds 5 fake farmers in one grid cell.
                  </p>
                  <div className="mt-3">
                    <FarmerImportForm orgId={org.id} sampleCsv={sampleCsv} />
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="nb-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-ink bg-paper px-5 py-3">
              <h2 className="font-display text-2xl leading-none">Imported farmers</h2>
              <span className="nb-stamp bg-paper-light">{farmers.length} records</span>
            </div>
            {farmers.length === 0 ? (
              <p className="p-5 text-sm text-muted">
                No farmers yet. Use “Import demo farmers” above to add five.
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
                        <td data-label="Ref" className="font-mono text-xs">
                          {farmer.externalRef}
                        </td>
                        <td data-label="Farmer">{farmer.displayName}</td>
                        <td data-label="Phone" className="font-mono text-xs">
                          {farmer.maskedPhone}
                        </td>
                        <td data-label="Grid cell" className="font-mono text-xs">
                          {farmer.gridCellId}
                        </td>
                        <td
                          data-label="Payout wallet"
                          className="font-mono text-xs"
                          title={farmer.payoutAddress}
                        >
                          {shortHash(farmer.payoutAddress)}
                        </td>
                        <td data-label="Status">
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
        </>
      ) : null}
    </div>
  );
}
