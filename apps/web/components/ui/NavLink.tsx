"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`border-2 px-2 py-1 text-xs font-semibold sm:px-3 sm:py-1.5 sm:text-sm ${
        active
          ? "border-yellow bg-yellow text-ink"
          : "border-paper-light/40 text-paper-light hover:border-yellow hover:text-yellow"
      }`}
    >
      {label}
    </Link>
  );
}
