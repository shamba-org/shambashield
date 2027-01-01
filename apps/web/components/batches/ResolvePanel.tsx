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
        <span className="nb-label">Outcome</span>
        <div className="flex flex-wrap gap-3">
          <label
            className={`flex cursor-pointer items-center gap-2 border-2 border-ink px-3 py-2 font-semibold ${
              triggered ? "bg-yellow" : "bg-paper-light"
            }`}
          >
            <input
              type="radio"
              checked={triggered}
              onChange={() => setTriggered(true)}
              className="accent-ink"
            />
            Triggered (payouts due)
          </label>
          <label
            className={`flex cursor-pointer items-center gap-2 border-2 border-ink px-3 py-2 font-semibold ${
              !triggered ? "bg-yellow" : "bg-paper-light"
            }`}
          >
            <input
              type="radio"
              checked={!triggered}
              onChange={() => setTriggered(false)}
              className="accent-ink"
            />
            Expired (no payouts)
          </label>
        </div>
      </div>
      <label className="block">
        <span className="nb-label">Evidence (stored as a hash on chain)</span>
        <textarea
          required
          value={evidence}
          onChange={(event) => setEvidence(event.target.value)}
          rows={3}
          placeholder="Reference the evidence behind this decision."
          className="nb-input mt-2"
        />
      </label>
    </ChainSubmitPanel>
  );
}
