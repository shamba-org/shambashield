import Link from "next/link";

export function PublicHeader({ network }: { network?: string }) {
  return (
    <header className="border-b-[3px] border-ink bg-ink text-paper-light">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6">
        <Link
          href="/"
          className="border-2 border-paper-light bg-yellow px-3 py-1 font-display text-xl leading-none text-ink shadow-[3px_3px_0_0_#fffdf7]"
        >
          ShambaShield
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/public"
            className="text-sm font-semibold text-paper-light hover:text-yellow"
          >
            Public ledger
          </Link>
          {network ? (
            <span className="font-mono text-xs text-paper-light/70">
              {network}
            </span>
          ) : null}
          <Link href="/sign-in" className="nb-button nb-button-light nb-button-sm">
            Cooperative sign-in
          </Link>
        </div>
      </div>
    </header>
  );
}
