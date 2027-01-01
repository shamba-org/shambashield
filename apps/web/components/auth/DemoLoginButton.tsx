"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { demoLoginAction } from "@/lib/actions";

export function DemoLoginButton({
  label = "Open the live demo",
  className = "nb-button",
}: {
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setIsPending(true);
    setError(null);
    const result = await demoLoginAction();
    setIsPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push("/batches");
    router.refresh();
  }

  return (
    <div>
      <button type="button" onClick={handleClick} disabled={isPending} className={className}>
        {isPending ? "Opening demo..." : label}
      </button>
      {error !== null ? (
        <p role="alert" className="mt-2 max-w-xs text-sm font-semibold text-red">
          {error}
        </p>
      ) : null}
    </div>
  );
}
