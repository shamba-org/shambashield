import type { ReactNode } from "react";

interface ScaffoldNoticeProps {
  title: string;
  children?: ReactNode;
}

export function ScaffoldNotice({ title, children }: ScaffoldNoticeProps) {
  return (
    <section className="mx-auto max-w-3xl p-6">
      <h1 className="font-display text-4xl leading-none">{title}</h1>
      <div className="nb-alert nb-alert-warning mt-4">
        <p className="font-bold">Scaffold page. This screen is not connected to the API yet.</p>
        {children ? <div className="mt-2">{children}</div> : null}
      </div>
    </section>
  );
}
