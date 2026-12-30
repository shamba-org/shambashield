import { NotImplementedError } from "@shambashield/shared";

export interface CashoutInput {
  claimId: string;
  wallet: string;
  amountStroops: bigint;
  phoneHash: string;
}

export interface CashoutResult {
  externalId: string;
  status: "pending" | "paid" | "failed";
}

/** Partner adapter. The pilot uses one anchor or wallet partner. */
export interface AnchorAdapter {
  readonly provider: string;
  createCashout(input: CashoutInput): Promise<CashoutResult>;
  getCashoutStatus(externalId: string): Promise<CashoutResult>;
  verifyWebhook(payload: unknown, signature: string): boolean;
}

/** Placeholder adapter until a pilot anchor is signed. */
export const anchorAdapterStub: AnchorAdapter = {
  provider: "unconfigured",
  async createCashout(_input: CashoutInput): Promise<CashoutResult> {
    throw new NotImplementedError("AnchorAdapter.createCashout");
  },
  async getCashoutStatus(_externalId: string): Promise<CashoutResult> {
    throw new NotImplementedError("AnchorAdapter.getCashoutStatus");
  },
  verifyWebhook(_payload: unknown, _signature: string): boolean {
    throw new NotImplementedError("AnchorAdapter.verifyWebhook");
  },
};
