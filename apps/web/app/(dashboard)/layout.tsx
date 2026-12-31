import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/actions";
import { getSession } from "@/lib/session";

const navItems = [
  { href: "/farmers", label: "Farmers" },
  { href: "/batches", label: "Batches" },
  { href: "/ops/exceptions", label: "Ops" },
  { href: "/public", label: "Public view" },
] as const;

export default async function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  const session = await getSession();
  if (session === null) {
    redirect("/sign-in");
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-6 px-6 py-4">
          <Link href="/batches" className="text-lg font-semibold text-emerald-900">
            ShambaShield
          </Link>
          <nav className="flex flex-wrap gap-4 text-sm" aria-label="Cooperative workspace">
            {navItems.map((item) => (
              <Link key={item.href} href={item.href} className="hover:underline">
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="max-w-48 truncate text-xs text-slate-600" title={session.email}>
              {session.email}
            </span>
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50"
              >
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
