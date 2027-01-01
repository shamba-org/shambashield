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
  {
    number: "01",
    title: "Enroll farmers",
    body: "A cooperative lists each farmer with a payout wallet and a rainfall grid cell.",
  },
  {
    number: "02",
    title: "Measure the season",
    body: "Two independent weather sources report rainfall for that grid cell.",
  },
  {
    number: "03",
    title: "Contract pays",
    body: "If rainfall is below the agreed line, every enrolled farmer gets the fixed payout.",
  },
] as const;

const problems = [
  {
    title: "Drought hits income fast",
    body: "A failed rainy season can erase a smallholder farmer's income before any help arrives.",
  },
  {
    title: "Paper claims are slow",
    body: "Loss visits, forms, and manual checks take weeks. Farmers often give up before payment.",
  },
  {
    title: "Farmers need certainty",
    body: "A clear rule at the start of the season is worth more than a promise after the loss.",
  },
] as const;

const steps = [
  {
    number: "1",
    title: "The cooperative enrolls members",
    body: "Each farmer is placed in a rainfall grid cell and linked to a Stellar payout wallet. Farmer records stay private.",
  },
  {
    number: "2",
    title: "Satellite data sets the outcome",
    body: "Season rainfall comes from independent weather sources. The agreed threshold is fixed before the season starts.",
  },
  {
    number: "3",
    title: "The smart contract decides",
    body: "If rainfall is below the threshold, the cover triggers. If not, the season expires and no payout is due.",
  },
  {
    number: "4",
    title: "Farmers get paid automatically",
    body: "Every enrolled farmer can claim the same fixed payout through a Merkle proof. No claim form, no loss visit.",
  },
] as const;

const audiences = [
  {
    title: "Farmer cooperatives",
    body: "Offer a simple drought safety net to members without building an insurance back office.",
  },
  {
    title: "Smallholder farmers",
    body: "Know the payout amount before the season starts and receive it on time when drought hits.",
  },
  {
    title: "Capital providers",
    body: "See every batch, rule, and payout on a public ledger before funding a season.",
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
            <Link href="#use-case" className="hidden text-paper-light hover:text-yellow sm:inline">
              Use case
            </Link>
            <Link href="/public" className="text-paper-light hover:text-yellow">
              Public ledger
            </Link>
            <Link href="/sign-in" className="nb-button nb-button-light nb-button-sm">
              Cooperative sign-in
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-5 py-8 sm:px-6 sm:py-12">
        <section className="nb-panel overflow-hidden">
          <div className="grid lg:grid-cols-[1.15fr_0.85fr]">
            <div className="p-6 sm:p-10">
              <p className="font-mono text-sm text-blue">
                Satellite-triggered drought cover on Stellar
              </p>
              <h1 className="mt-3 font-display text-5xl leading-[0.9] sm:text-6xl lg:text-7xl">
                When rain falls short, the payout is automatic.
              </h1>
              <p className="mt-5 max-w-2xl text-base text-muted">
                ShambaShield helps farmer cooperatives protect members from drought. Satellite
                rainfall data and a Stellar smart contract replace slow claim forms with fast,
                transparent payouts.
              </p>
              <div className="mt-7 flex flex-wrap items-start gap-3">
                {demoEmail !== null ? (
                  <DemoLoginButton label="Open the live demo" className="nb-button" />
                ) : (
                  <Link href="/sign-in" className="nb-button">
                    Cooperative sign-in
                  </Link>
                )}
                <Link href="/public" className="nb-button nb-button-light">
                  Open the public ledger
                </Link>
              </div>
              <p className="mt-4 font-mono text-xs text-muted">
                Testnet only. No real funds. Not audited. Mainnet is not deployed.
              </p>
            </div>

            <aside className="flex flex-col justify-between border-t-[3px] border-ink bg-yellow p-6 sm:p-8 lg:border-l-[3px] lg:border-t-0">
              <div>
                <p className="font-mono text-xs">Phase 0 proof / live on Testnet</p>
                <h2 className="mt-2 font-display text-4xl leading-[0.95]">
                  Rain below the line. Contract pays.
                </h2>
                <div className="mt-6 space-y-3">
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
              <span className="nb-hero-stamp mt-6 inline-block self-start border-[3px] border-ink bg-ink px-4 py-2 font-display text-lg leading-none text-paper-light shadow-[5px_5px_0_0_#fffdf7]">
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

        <section className="space-y-5">
          <div className="max-w-2xl">
            <p className="font-mono text-sm text-blue">Why it matters</p>
            <h2 className="mt-2 font-display text-4xl leading-[0.95] sm:text-5xl">
              Drought cover that does not depend on paperwork.
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {problems.map((item) => (
              <article key={item.title} className="nb-panel p-5">
                <h3 className="font-display text-2xl leading-none">{item.title}</h3>
                <p className="mt-3 text-sm text-muted">{item.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="nb-panel overflow-hidden scroll-mt-6">
          <div className="border-b-[3px] border-ink bg-paper px-5 py-4 sm:px-6">
            <p className="font-mono text-sm text-blue">How it works</p>
            <h2 className="mt-2 font-display text-4xl leading-[0.95] sm:text-5xl">
              Four steps from season start to payout.
            </h2>
          </div>
          <div className="grid gap-0 md:grid-cols-2">
            {steps.map((step) => (
              <article key={step.number} className="border-b-2 border-ink p-5 sm:p-6 md:border-r-2 last:border-b-0 md:[&:nth-child(2n)]:border-r-0 md:[&:nth-child(n+3)]:border-b-0">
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
          <div className="border-t-[3px] border-ink bg-paper px-5 py-3 font-mono text-xs text-muted sm:px-6">
            Every batch, rainfall observation, and payout is public. Farmer identities are never
            published.
          </div>
        </section>

        <section id="use-case" className="nb-panel overflow-hidden scroll-mt-6">
          <div className="grid lg:grid-cols-[1.1fr_0.9fr]">
            <div className="p-6 sm:p-8">
              <p className="font-mono text-sm text-blue">Use case</p>
              <h2 className="mt-2 font-display text-4xl leading-[0.95] sm:text-5xl">
                A season in one cooperative.
              </h2>
              <p className="mt-5 text-base text-muted">
                A maize cooperative in semi-arid Kenya enrolls 200 farmers for the long rains.
                Each farmer gives a payout wallet and a grid cell. The season total is 40 mm
                against an 80 mm trigger.
              </p>
              <p className="mt-4 text-base text-muted">
                Two weather sources agree. The cover triggers and the contract releases the fixed
                payout to every enrolled farmer. The cooperative does not chase claim forms.
                Farmers do not wait for loss adjusters.
              </p>
              <div className="mt-6 border-2 border-ink bg-yellow p-4">
                <p className="font-mono text-xs">Phase 0 Testnet proof</p>
                <p className="mt-2 text-sm">
                  A drought batch paid five enrolled farmers 10 test USDC (SHUSD) each. A second
                  batch expired with no payout. Both batches and their Merkle roots are on the
                  public ledger.
                </p>
              </div>
              <div className="mt-5">
                <Link href="/public" className="nb-link text-sm">
                  Check the public ledger
                </Link>
              </div>
            </div>
            <aside className="border-t-[3px] border-ink bg-ink p-6 text-paper-light sm:p-8 lg:border-l-[3px] lg:border-t-0">
              <p className="font-mono text-sm text-yellow">Built for</p>
              <div className="mt-5 space-y-4">
                {audiences.map((item) => (
                  <div key={item.title} className="border-2 border-paper-light/40 p-4">
                    <h3 className="font-display text-2xl leading-none text-yellow">{item.title}</h3>
                    <p className="mt-2 text-sm text-paper-light/80">{item.body}</p>
                  </div>
                ))}
              </div>
            </aside>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <article className="nb-panel p-5">
            <p className="font-mono text-xs text-blue">Public proof</p>
            <h3 className="mt-2 font-display text-2xl leading-none">Anyone can verify a payout.</h3>
            <p className="mt-3 text-sm text-muted">
              Every batch shows its rainfall observation, trigger rule, Merkle root, and on-chain
              record. No account is needed to check it.
            </p>
          </article>
          <article className="nb-panel p-5">
            <p className="font-mono text-xs text-blue">Fast rails</p>
            <h3 className="mt-2 font-display text-2xl leading-none">Built on Stellar Testnet.</h3>
            <p className="mt-3 text-sm text-muted">
              Low-cost transactions and a public ledger make small, frequent payouts practical for
              cooperatives.
            </p>
          </article>
          <article className="nb-panel p-5">
            <p className="font-mono text-xs text-blue">Farmer privacy</p>
            <h3 className="mt-2 font-display text-2xl leading-none">Proof without names.</h3>
            <p className="mt-3 text-sm text-muted">
              Public pages show batches and aggregate totals only. Farmer identities stay inside
              the cooperative workspace.
            </p>
          </article>
        </section>

        <section className="nb-panel overflow-hidden">
          <div className="grid lg:grid-cols-[1.2fr_0.8fr]">
            <div className="p-6 sm:p-8">
              <p className="font-mono text-sm text-blue">Try the flow</p>
              <h2 className="mt-2 font-display text-4xl leading-[0.95] sm:text-5xl">
                Open the demo cooperative workspace.
              </h2>
              <p className="mt-4 max-w-2xl text-sm text-muted">
                The shared demo account is prefilled on the sign-in page. One click opens the
                workspace with the Phase 0 proof batches, farmers, and payout checks. No sign-up
                and no invite code are needed for visitors.
              </p>
              <div className="mt-6 flex flex-wrap items-start gap-3">
                {demoEmail !== null ? (
                  <DemoLoginButton
                    label="Enter the demo workspace"
                    className="nb-button nb-button-blue"
                  />
                ) : (
                  <Link href="/sign-in" className="nb-button">
                    Go to sign-in
                  </Link>
                )}
                <Link href="/public" className="nb-button nb-button-light">
                  View public data
                </Link>
              </div>
            </div>
            <div className="border-t-[3px] border-ink bg-yellow p-6 sm:p-8 lg:border-l-[3px] lg:border-t-0">
              <p className="font-mono text-xs">Demo includes</p>
              <ul className="mt-4 space-y-2 text-sm font-semibold">
                <li>Cover batches and their trigger rules</li>
                <li>Enrolled farmers and payout status</li>
                <li>Merkle proofs and root checks</li>
                <li>Public transparency pages</li>
              </ul>
              <p className="mt-5 font-mono text-xs text-muted">
                Fake proof data. Testnet only. No real farmer data and no real funds.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t-[3px] border-ink bg-ink text-paper-light">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs text-paper-light/70 sm:px-6">
          <span>ShambaShield / satellite-triggered drought cover on Stellar Testnet</span>
          <div className="flex flex-wrap gap-4 font-semibold">
            <Link href="/public" className="hover:text-yellow">
              Public ledger
            </Link>
            <Link href="/sign-in" className="hover:text-yellow">
              Cooperative sign-in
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
              Download sample farmers CSV
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
