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
      description="Sign with the cooperative wallet to register this batch. Chain sync adds the on-chain batch ID after the transaction confirms."
      network={network}
      defaultSource={defaultSource}
      sourceHint="Prefilled with the cooperative wallet. It pays the fee and authorizes the batch."
      prepareLabel="Prepare registration"
      prepare={(source) => prepareBatchAction(batchId, source)}
      confirm={(signedXdr) => confirmBatchAction(batchId, signedXdr)}
    />
  );
}
