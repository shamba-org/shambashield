export interface CashoutInput {
  claimId: string;
  wallet: string;
  amountStroops: bigint;
  phoneHash: string;
}

export type CashoutResultStatus = "pending" | "paid" | "failed" | "reversed";

export interface CashoutResult {
  externalId: string;
  status: CashoutResultStatus;
}

export interface AnchorWebhookInput {
  /** Exact request body text that the partner signed. */
  rawBody: string;
  /** Hex HMAC-SHA256 signature. A leading `sha256=` is accepted. */
  signature: string;
  /** Unix seconds as text, from the webhook timestamp header. */
  timestamp: string | null;
}

/** Partner adapter. The pilot uses one anchor or wallet partner. */
export interface AnchorAdapter {
  readonly provider: string;
  createCashout(input: CashoutInput): Promise<CashoutResult>;
  getCashoutStatus(externalId: string): Promise<CashoutResult>;
  verifyWebhook(input: AnchorWebhookInput): boolean;
}
