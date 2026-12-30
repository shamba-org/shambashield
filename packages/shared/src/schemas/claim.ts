import { z } from "zod";
import { MAX_PROOF_DEPTH } from "../constants.ts";
import {
  isoUtcTimestampSchema,
  positiveStroopsSchema,
  stellarAccountAddressSchema,
  uuidSchema,
} from "./common.ts";

export const claimStatusSchema = z.enum(["pending", "submitted", "confirmed", "failed"]);
export const cashoutStatusSchema = z.enum(["pending", "paid", "failed", "reversed"]);

export const claimSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  enrollmentId: uuidSchema,
  wallet: stellarAccountAddressSchema,
  amountStroops: positiveStroopsSchema,
  status: claimStatusSchema,
  attempts: z.number().int().min(0),
  txHash: z.string().nullable(),
  paidAt: isoUtcTimestampSchema.nullable(),
  failureCode: z.string().nullable(),
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema,
});

export const claimProofInputSchema = z.object({
  batchId: uuidSchema,
  wallet: stellarAccountAddressSchema,
  proof: z.array(z.string()).max(MAX_PROOF_DEPTH),
});

export const cashoutRequestSchema = z.object({
  id: uuidSchema,
  claimId: uuidSchema,
  provider: z.string().min(1).max(64),
  externalId: z.string().nullable(),
  status: cashoutStatusSchema,
  amountLocal: z
    .string()
    .regex(/^(0|[1-9]\d*)$/)
    .nullable(),
  currency: z.string().length(3).nullable(),
  failureCode: z.string().nullable(),
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema,
});

export type Claim = z.infer<typeof claimSchema>;
export type ClaimProofInput = z.infer<typeof claimProofInputSchema>;
export type CashoutRequest = z.infer<typeof cashoutRequestSchema>;
