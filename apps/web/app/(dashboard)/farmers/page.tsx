import Link from "next/link";
import { FarmerImportForm } from "@/components/farmers/FarmerImportForm";
import { apiFetch } from "@/lib/api-client";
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
    const orgs = await apiFetch<{ organizations: OrganizationSummary[] }>("/api/orgs", {
      cache: "no-store",
    });
    const org =
      orgs.organizations.find((item) => item.status === "active") ??
      orgs.organizations[0] ??
      null;
    if (org === null) {
      return { org: null, farmers: [], error: null };
    }
    const response = await apiFetch<{ farmers: FarmerRow[] }>(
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
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Farmers</h1>
        <p className="mt-1 text-sm text-slate-600">
          Import fake farmer records from CSV. Names and phone numbers are encrypted at rest.
          Payroll wallets are stored as active payout accounts.
        </p>
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
        Local demo only. Sign-in and organization roles are not wired yet. Use fake data from{" "}
        <code className="rounded bg-white px-1 py-0.5">tests/fixtures/farmers.csv</code>. Do not
        upload real farmer data.
      </div>

      {error !== null ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-medium">Could not load the cooperative data.</p>
          <p className="mt-1">{error}</p>
          <p className="mt-2">
            Start PostgreSQL, run{" "}
            <code className="rounded bg-white px-1">pnpm --filter @shambashield/db db:migrate</code>{" "}
            and{" "}
            <code className="rounded bg-white px-1">pnpm --filter @shambashield/db db:seed</code>,
            then start the API on port 3001.
          </p>
        </div>
      ) : null}

      {error === null && org === null ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          No cooperative exists yet. Run{" "}
          <code className="rounded bg-white px-1">pnpm --filter @shambashield/db db:seed</code> to
          create the local demo cooperative, then reload this page.
        </div>
      ) : null}

      {org !== null ? (
        <>
          <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{org.name}</h2>
                <p className="text-sm text-slate-600">
                  {org.region}, {org.country} · settlement wallet{" "}
                  <span className="font-mono text-xs">{org.settlementAddress}</span>
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-900">
                {org.status}
              </span>
            </div>
            <div className="mt-5">
              <h3 className="text-sm font-semibold">Import farmers from CSV</h3>
              <p className="mt-1 text-xs text-slate-600">
                Required columns: external_ref, full_name, phone, lat, lon, payout_address,
                payout_provider, consent_version, consent_language, consent_method,
                consent_captured_at.
              </p>
              <div className="mt-3">
                <FarmerImportForm orgId={org.id} />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-emerald-900/10 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Imported farmers</h2>
              <span className="text-sm text-slate-600">{farmers.length} records</span>
            </div>
            {farmers.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600">
                No farmers imported yet. Upload{" "}
                <code className="rounded bg-slate-100 px-1">tests/fixtures/farmers.csv</code> to
                add five fake farmers in one grid cell.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Ref</th>
                      <th className="py-2 pr-4">Farmer</th>
                      <th className="py-2 pr-4">Phone</th>
                      <th className="py-2 pr-4">Grid cell</th>
                      <th className="py-2 pr-4">Payout wallet</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {farmers.map((farmer) => (
                      <tr key={farmer.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 pr-4 font-mono text-xs">{farmer.externalRef}</td>
                        <td className="py-3 pr-4">{farmer.displayName}</td>
                        <td className="py-3 pr-4 font-mono text-xs">{farmer.maskedPhone}</td>
                        <td className="py-3 pr-4 font-mono text-xs">{farmer.gridCellId}</td>
                        <td className="py-3 pr-4 font-mono text-xs" title={farmer.payoutAddress}>
                          {shortHash(farmer.payoutAddress)}
                        </td>
                        <td className="py-3">
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900">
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
            <Link
              href="/batches"
              className="inline-flex rounded-lg bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900"
            >
              Go to batches
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
