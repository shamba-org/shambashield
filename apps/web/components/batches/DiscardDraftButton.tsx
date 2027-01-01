"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { discardBatchAction } from "@/lib/actions";

export function DiscardDraftButton({
  batchId,
  seasonName,
}: {
  batchId: string;
  seasonName: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDiscard() {
    if (busy) {
      return;
    }
    const confirmed = window.confirm(
      `Discard the local draft "${seasonName}"? This removes the draft and its enrollments from the demo database. No Testnet transaction is sent. This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }
    setBusy(true);
    setError(null);
    const result = await discardBatchAction(batchId);
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push("/batches");
    router.refresh();
  }

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={handleDiscard}
        disabled={busy}
        className="nb-button nb-button-light nb-button-sm"
      >
        {busy ? "Discarding..." : "Discard draft"}
      </button>
      {error !== null ? (
        <div className="nb-alert nb-alert-danger mt-3" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
