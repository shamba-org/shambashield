import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoLoginButton } from "@/components/auth/DemoLoginButton";
import { SignInForm } from "@/components/auth/SignInForm";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  const session = await getSession();
  if (session !== null) {
    redirect("/batches");
  }
  const demoEmail = process.env.DEMO_LOGIN_EMAIL?.trim().toLowerCase() || null;

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <aside className="flex flex-col justify-between border-b-[3px] border-ink bg-ink p-6 text-paper-light sm:p-10 lg:border-b-0 lg:border-r-[3px]">
        <div>
          <Link
            href="/"
            className="inline-flex border-2 border-paper-light bg-yellow px-3 py-1 font-display text-xl leading-none text-ink shadow-[3px_3px_0_0_#fffdf7]"
          >
            ShambaShield
          </Link>
          <p className="mt-14 font-mono text-sm text-yellow">Field ledger for drought cover</p>
          <h1 className="mt-3 max-w-xl font-display text-5xl leading-[0.9] sm:text-7xl">
            Rain falls below the line. The contract pays.
          </h1>
          <p className="mt-6 max-w-md text-paper-light/80">
            Satellite rainfall decides each season. Enrolled farmers get paid without claim
            forms. Every batch and payout is public on Stellar.
          </p>
        </div>
        <div className="mt-12 hidden gap-6 border-t-2 border-paper-light/30 pt-5 font-mono text-xs text-paper-light/60 sm:flex">
          <span>Testnet proof complete</span>
          <span>No real funds</span>
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="nb-panel p-6 sm:p-8">
            <h2 className="font-display text-3xl leading-none">
              Sign in to the cooperative workspace
            </h2>
            <p className="mt-3 text-sm text-muted">
              Invite-only. Enter your work email and the single-use code from your operations
              contact. Each code works once and expires after 24 hours.
            </p>
            <div className="mt-6">
              <SignInForm defaultEmail={demoEmail ?? ""} />
            </div>
            {demoEmail !== null ? (
              <div className="mt-6 border-t-2 border-ink pt-5">
                <p className="font-mono text-xs text-blue">Visitor demo</p>
                <p className="mt-1 text-sm text-muted">
                  The demo email is prefilled above. Open the shared demo workspace with one
                  click. No invite code is needed.
                </p>
                <div className="mt-3">
                  <DemoLoginButton
                    label="Enter demo workspace"
                    className="nb-button nb-button-blue w-full"
                  />
                </div>
              </div>
            ) : null}
          </div>
          <p className="mt-5 text-xs text-muted">
            Sessions last 12 hours on this device. The public transparency page needs no sign-in.{" "}
            <Link href="/public" className="nb-link">
              Open the public ledger
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
