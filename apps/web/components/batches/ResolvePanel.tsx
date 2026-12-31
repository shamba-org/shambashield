"use client";

import { useState } from "react";
import { confirmResolveAction, prepareResolveAction } from "@/lib/actions";
import { ChainSubmitPanel } from "./ChainSubmitPanel";

export function ResolvePanel({
  batchId,
  network,
  defaultSource,
}: {
  batchId: string;
  network: string;
  defaultSource: string;
}) {
  const [triggered, setTriggered] = useState(true);
  const [evidence, setEvidence] = useState("");

  return (
    <ChainSubmitPanel
      title="Admin resolve (ops only)"
      description="Fallback resolution when the oracle path stalls. Only allow-listed operations admins can submit; everyone else sees an error."
      network={network}
      defaultSource={defaultSource}
      sourceHint="The admin wallet authorizes the resolution."
      prepareLabel="Prepare resolution"
      prepare={(source) => prepareResolveAction(batchId, source, triggered, evidence)}
      confirm={(signedXdr) => confirmResolveAction(batchId, signedXdr)}
    >
      <div className="space-y-2 text-sm">
        <span className="font-medium">Outcome</span>
        <div className="flex gap-4">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={triggered}
              onChange={() => setTriggered(true)}
            />
            Triggered (payouts due)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={!triggered}
              onChange={() => setTriggered(false)}
            />
            Expired (no payouts)
          </label>
        </div>
      </div>
      <label className="block text-sm">
        <span className="font-medium">Evidence (stored as a hash on chain)</span>
        <textarea
          required
          value={evidence}
          onChange={(event) => setEvidence(event.target.value)}
          rows={3}
          placeholder="Reference the evidence behind this decision."
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
        />
      </label>
    </ChainSubmitPanel>
  );
}
