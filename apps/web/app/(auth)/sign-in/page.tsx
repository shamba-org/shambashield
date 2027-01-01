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
    <div className="grid min-h-screen lg:grid-cols-[1fr_1fr]">
      <aside className="flex flex-col justify-between border-b-[3px] border-ink bg-ink p-6 text-paper-light sm:p-10 lg:border-b-0 lg:border-r-[3px]">
        <Link
          href="/"
          className="inline-flex self-start border-2 border-paper-light bg-yellow px-3 py-1 font-display text-xl leading-none text-ink shadow-[3px_3px_0_0_#fffdf7]"
        >
          ShambaShield
        </Link>
        <div>
          <h1 className="max-w-xl font-display text-5xl leading-[0.9] sm:text-7xl">
            Rain falls short. The contract pays.
          </h1>
          <p className="mt-5 max-w-md text-paper-light/80">
            Drought cover for farmer cooperatives on Stellar Testnet.
          </p>
        </div>
        <p className="font-mono text-xs text-paper-light/60">
          Testnet only. Fake data. No real funds.
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="nb-panel p-6 sm:p-8">
            {demoEmail !== null ? (
              <>
                <h2 className="font-display text-3xl leading-none">Open the demo workspace</h2>
                <p className="mt-2 text-sm text-muted">
                  Shared read-only demo account. No sign-up or code needed.
                </p>
                <div className="mt-5">
                  <DemoLoginButton
                    label="Enter demo workspace"
                    className="nb-button nb-button-blue w-full"
                  />
                </div>
                <details className="mt-6 border-t-2 border-ink pt-4">
                  <summary className="cursor-pointer text-sm font-semibold text-blue">
                    Sign in with an invite code
                  </summary>
                  <div className="mt-4">
                    <SignInForm defaultEmail={demoEmail} />
                  </div>
                </details>
              </>
            ) : (
              <>
                <h2 className="font-display text-3xl leading-none">Sign in</h2>
                <p className="mt-2 text-sm text-muted">
                  Use your work email and single-use invite code.
                </p>
                <div className="mt-5">
                  <SignInForm defaultEmail="" />
                </div>
              </>
            )}
          </div>
          <p className="mt-5 text-xs text-muted">
            <Link href="/public" className="nb-link">
              Open the public ledger
            </Link>{" "}
            without signing in.
          </p>
        </div>
      </main>
    </div>
  );
}
