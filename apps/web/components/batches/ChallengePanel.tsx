"use client";

import { useState } from "react";
import { confirmChallengeAction, prepareChallengeAction } from "@/lib/actions";
import { ChainSubmitPanel } from "./ChainSubmitPanel";

export function ChallengePanel({
  batchId,
  network,
  defaultSource,
}: {
  batchId: string;
  network: string;
  defaultSource: string;
}) {
  const [reason, setReason] = useState("");

  return (
    <ChainSubmitPanel
      title="Challenge the proposal"
      description="Dispute the oracle observation before the challenge deadline. The reason text is hashed and the hash is stored on chain; keep the text for the dispute record."
      network={network}
      defaultSource={defaultSource}
      sourceHint="The cooperative wallet authorizes the challenge."
      prepareLabel="Prepare challenge"
      prepare={(source) => prepareChallengeAction(batchId, source, reason)}
      confirm={(signedXdr) => confirmChallengeAction(batchId, signedXdr)}
    >
      <label className="block text-sm">
        <span className="font-medium">Reason (stored as a hash on chain)</span>
        <textarea
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={3}
          placeholder="Why is the observation wrong? Reference the evidence."
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
        />
      </label>
    </ChainSubmitPanel>
  );
}
