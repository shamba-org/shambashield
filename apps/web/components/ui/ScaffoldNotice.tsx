import type { ReactNode } from "react";

interface ScaffoldNoticeProps {
  title: string;
  children?: ReactNode;
}

export function ScaffoldNotice({ title, children }: ScaffoldNoticeProps) {
  return (
    <section className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-medium">Scaffold page. This screen is not connected to the API yet.</p>
        {children ? <div className="mt-2">{children}</div> : null}
      </div>
    </section>
  );
}
