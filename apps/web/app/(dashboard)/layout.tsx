import Link from "next/link";
import type { ReactNode } from "react";

const navItems = [
  { href: "/farmers", label: "Farmers" },
  { href: "/batches", label: "Batches" },
  { href: "/ops/exceptions", label: "Exceptions" },
  { href: "/ops/reconciliation", label: "Reconciliation" },
] as const;

export default function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-emerald-900/10 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-6 px-6 py-4">
          <Link href="/public" className="text-lg font-semibold text-emerald-900">
            ShambaShield
          </Link>
          <nav className="flex flex-wrap gap-4 text-sm" aria-label="Operations">
            {navItems.map((item) => (
              <Link key={item.href} href={item.href} className="hover:underline">
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
