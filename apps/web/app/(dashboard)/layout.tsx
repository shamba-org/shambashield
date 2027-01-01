import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/actions";
import { getSession } from "@/lib/session";
import { NavLink } from "@/components/ui/NavLink";

const navItems = [
  { href: "/batches", label: "Batches" },
  { href: "/farmers", label: "Farmers" },
  { href: "/public", label: "Public ledger" },
  { href: "/ops/exceptions", label: "Ops" },
] as const;

export default async function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await getSession();
  if (session === null) {
    redirect("/sign-in");
  }

  return (
    <div className="min-h-screen">
      <header className="border-b-[3px] border-ink bg-ink text-paper-light">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 sm:px-6">
          <Link
            href="/batches"
            className="order-1 border-2 border-paper-light bg-yellow px-3 py-1 font-display text-lg leading-none text-ink shadow-[3px_3px_0_0_#fffdf7]"
          >
            ShambaShield
          </Link>
          <nav
            className="order-3 flex w-full flex-wrap gap-1.5 sm:order-2 sm:w-auto sm:flex-1 sm:gap-2 sm:pl-2"
            aria-label="Cooperative workspace"
          >
            {navItems.map((item) => (
              <NavLink key={item.href} href={item.href} label={item.label} />
            ))}
          </nav>
          <div className="order-2 ml-auto flex items-center gap-3 sm:order-3">
            {session.readOnly === true ? (
              <span className="nb-stamp bg-yellow text-[10px] text-ink">Read-only demo</span>
            ) : null}
            <span
              className="hidden max-w-48 truncate font-mono text-xs text-paper-light/70 sm:inline"
              title={session.email}
            >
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
