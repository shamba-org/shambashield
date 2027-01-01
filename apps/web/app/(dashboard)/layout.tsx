import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/actions";
import { getSession } from "@/lib/session";

const navItems = [
  { href: "/farmers", label: "Farmers" },
  { href: "/batches", label: "Batches" },
  { href: "/ops/exceptions", label: "Ops" },
  { href: "/public", label: "Public ledger" },
] as const;

export default async function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await getSession();
  if (session === null) {
    redirect("/sign-in");
  }

  return (
    <div className="min-h-screen">
      <header className="border-b-[3px] border-ink bg-ink text-paper-light">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-5 py-3 sm:px-6">
          <Link
            href="/batches"
            className="border-2 border-paper-light bg-yellow px-3 py-1 font-display text-lg leading-none text-ink shadow-[3px_3px_0_0_#fffdf7]"
          >
            ShambaShield
          </Link>
          <nav className="flex flex-wrap gap-2 text-sm font-semibold" aria-label="Cooperative workspace">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="border-2 border-paper-light/40 px-3 py-1.5 text-paper-light hover:border-yellow hover:bg-yellow hover:text-ink"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="max-w-48 truncate font-mono text-xs text-paper-light/70" title={session.email}>
              {session.email}
            </span>
            <form action={logoutAction}>
              <button type="submit" className="nb-button nb-button-light nb-button-sm">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
