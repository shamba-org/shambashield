import Link from "next/link";
import { DemoLoginButton } from "@/components/auth/DemoLoginButton";
import { apiFetch } from "@/lib/api-client";
import type { PublicSummaryResponse } from "@/lib/api-types";
import { formatUsdcAmount } from "@/lib/format";

export const dynamic = "force-dynamic";

async function loadSummary(): Promise<PublicSummaryResponse | null> {
  try {
    return await apiFetch<PublicSummaryResponse>("/api/public/summary", { cache: "no-store" });
  } catch {
    return null;
  }
}

const heroSteps = [
  { number: "01", title: "Enroll farmers", body: "Add each farmer with a payout wallet and grid cell." },
  { number: "02", title: "Measure the season", body: "Two weather sources report rainfall." },
  { number: "03", title: "Contract pays", body: "Rain below the line pays every farmer." },
] as const;

const steps = [
  {
    number: "1",
    title: "Enroll members",
    body: "The cooperative adds each farmer with a payout wallet and grid cell. Records stay private.",
  },
  {
    number: "2",
    title: "Set the rule",
    body: "The season and rainfall trigger are fixed before the season starts.",
  },
  {
    number: "3",
    title: "The contract decides",
    body: "Two weather sources agree on rainfall. Below the trigger, the cover pays. Above it, no payout is due.",
  },
  {
    number: "4",
    title: "Farmers get paid",
    body: "Every enrolled farmer claims the same fixed payout with a Merkle proof. No claim form.",
  },
] as const;

export default async function LandingPage() {
  const demoEmail = process.env.DEMO_LOGIN_EMAIL?.trim().toLowerCase() || null;
  const summary = await loadSummary();

  return (
    <div className="min-h-screen">
      <header className="border-b-[3px] border-ink bg-ink text-paper-light">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6">
          <Link
            href="/"
            className="border-2 border-paper-light bg-yellow px-3 py-1 font-display text-xl leading-none text-ink shadow-[3px_3px_0_0_#fffdf7]"
          >
            ShambaShield
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm font-semibold" aria-label="Main navigation">
            <Link href="#how-it-works" className="hidden text-paper-light hover:text-yellow sm:inline">
              How it works
            </Link>
            <Link href="/public" className="text-paper-light hover:text-yellow">
              Public ledger
            </Link>
            <Link href="/sign-in" className="nb-button nb-button-light nb-button-sm">
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-6 sm:py-10">
        <section className="nb-panel overflow-hidden">
          <div className="grid min-w-0 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="min-w-0 p-5 sm:p-10">
              <p className="font-mono text-sm text-blue">Drought cover on Stellar Testnet</p>
              <h1 className="mt-3 font-display text-4xl leading-[0.9] min-[380px]:text-5xl sm:text-6xl lg:text-7xl">
                Rain falls short. The payout is automatic.
              </h1>
              <p className="mt-5 max-w-xl text-base text-muted">
                ShambaShield gives farmer cooperatives a simple drought safety net. Satellite
                rainfall and a Stellar contract replace claim forms with fast payouts.
              </p>
              <div className="mt-7 flex flex-wrap items-start gap-3">
                {demoEmail !== null ? (
                  <DemoLoginButton label="Open the live demo" className="nb-button" />
                ) : (
                  <Link href="/sign-in" className="nb-button">
                    Sign in
                  </Link>
                )}
                <Link href="/public" className="nb-button nb-button-light">
                  Public ledger
                </Link>
              </div>
              <p className="mt-4 font-mono text-xs text-muted">
                Testnet only. Fake proof data. No real funds.
              </p>
            </div>

            <aside className="flex min-w-0 flex-col justify-between border-t-[3px] border-ink bg-yellow p-5 sm:p-8 lg:border-l-[3px] lg:border-t-0">
              <div>
                <p className="font-mono text-xs">Live on Testnet</p>
                <h2 className="mt-2 font-display text-4xl leading-[0.95]">
                  Rain below the line. Contract pays.
                </h2>
                <div className="mt-5 space-y-3">
                  {heroSteps.map((step) => (
                    <div key={step.number} className="border-2 border-ink bg-paper-light p-3">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-xs text-blue">{step.number}</span>
                        <p className="font-bold leading-none">{step.title}</p>
                      </div>
                      <p className="mt-1.5 text-xs text-muted">{step.body}</p>
                    </div>
                  ))}
                </div>
              </div>
              <span className="mt-5 inline-block self-start border-[3px] border-ink bg-ink px-4 py-2 font-display text-lg leading-none text-paper-light">
                The contract decides
              </span>
            </aside>
          </div>
        </section>

        {summary !== null ? (
          <section className="nb-stat-strip" aria-label="Live public totals">
            <div className="nb-stat-cell">
              <p className="font-mono text-xs text-muted">Cover batches</p>
              <p className="mt-2 font-display text-4xl leading-none">{summary.batches.total}</p>
            </div>
            <div className="nb-stat-cell">
              <p className="font-mono text-xs text-muted">Farmers covered</p>
              <p className="mt-2 font-display text-4xl leading-none">{summary.farmersCovered}</p>
            </div>
            <div className="nb-stat-cell">
              <p className="font-mono text-xs text-muted">Paid on Testnet</p>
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
        ) : null}

        <section id="how-it-works" className="nb-panel overflow-hidden scroll-mt-6">
          <div className="border-b-[3px] border-ink bg-paper px-5 py-4 sm:px-6">
            <p className="font-mono text-sm text-blue">How it works</p>
            <h2 className="mt-2 font-display text-4xl leading-[0.95] sm:text-5xl">
              Four steps from season start to payout.
            </h2>
          </div>
          <div className="grid gap-0 md:grid-cols-2">
            {steps.map((step) => (
              <article
                key={step.number}
                className="border-b-2 border-ink p-5 sm:p-6 md:border-r-2 last:border-b-0 md:[&:nth-child(2n)]:border-r-0 md:[&:nth-child(n+3)]:border-b-0"
              >
                <div className="flex items-start gap-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-ink bg-yellow font-display text-xl leading-none shadow-[2px_2px_0_0_#111111]">
                    {step.number}
                  </span>
                  <div>
                    <h3 className="font-display text-2xl leading-none">{step.title}</h3>
                    <p className="mt-2 text-sm text-muted">{step.body}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="border-t-[3px] border-ink bg-paper px-5 py-3 text-sm text-muted sm:px-6">
            A maize cooperative in Kenya enrolls 200 farmers. Season rain is 40 mm against an
            80 mm trigger. The contract pays every farmer.{" "}
            <Link href="/public" className="nb-link">
              See the public batches
            </Link>
          </div>
        </section>

        <section className="nb-panel flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
          <div>
            <h2 className="font-display text-3xl leading-none sm:text-4xl">
              Try the demo workspace.
            </h2>
            <p className="mt-2 text-sm text-muted">
              One click. Shared read-only demo account. Fake farmers, batches, and proofs.
            </p>
          </div>
          {demoEmail !== null ? (
            <DemoLoginButton label="Enter the demo workspace" className="nb-button nb-button-blue" />
          ) : (
            <Link href="/sign-in" className="nb-button">
              Go to sign-in
            </Link>
          )}
        </section>
      </main>

      <footer className="border-t-[3px] border-ink bg-ink text-paper-light">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs text-paper-light/70 sm:px-6">
          <span>ShambaShield / drought cover on Stellar Testnet</span>
          <div className="flex flex-wrap gap-4 font-semibold">
            <Link href="/public" className="hover:text-yellow">
              Public ledger
            </Link>
            <Link href="/sign-in" className="hover:text-yellow">
              Sign in
            </Link>
            <a
              href="/brand/shambashield-icon.svg"
              download="shambashield-icon.svg"
              className="hover:text-yellow"
            >
              Download icon (SVG)
            </a>
            <a
              href="/brand/shambashield-icon-512.png"
              download="shambashield-icon-512.png"
              className="hover:text-yellow"
            >
              Download icon (PNG)
            </a>
            <a href="/farmers.csv" download="farmers.csv" className="hover:text-yellow">
              Sample farmers CSV
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
