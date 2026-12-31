"use client";

import { confirmBatchAction, prepareBatchAction } from "@/lib/actions";
import { ChainSubmitPanel } from "./ChainSubmitPanel";

export function RegisterBatchPanel({
  batchId,
  network,
  defaultSource,
}: {
  batchId: string;
  network: string;
  defaultSource: string;
}) {
  return (
    <ChainSubmitPanel
      title="Register on Testnet"
      description="Build the cooperative-signed registration envelope, sign it in a Stellar wallet, and submit it. Chain sync picks up the on-chain batch ID from the registration event."
      network={network}
      defaultSource={defaultSource}
      sourceHint="The cooperative wallet pays the fee and authorizes the batch."
      prepareLabel="Prepare registration"
      prepare={(source) => prepareBatchAction(batchId, source)}
      confirm={(signedXdr) => confirmBatchAction(batchId, signedXdr)}
    />
  );
}
